import { addUserMessage, applyEvent, emptyTranscript } from '@wawjs/ai-client';
import type { Event, Transcript } from '@wawjs/ai-client';
import { textHash } from '../saved-agents/saved-agents.utils';

/**
 * Remote launch through Firestore. A computer that runs an agent (the host) lists itself as a device and
 * listens for commands; any other signed-in device of the same account writes commands and watches the
 * log of events. The agent token never goes to Firestore: the host talks to its own agent.
 *
 * agentApps/{appId}/users/{uid}/devices/{deviceId}                        the device
 *   .../commands/{commandId}                                              what a remote device asks for
 *   .../sessions/{sessionId}                                              a session the relay carries
 *   .../sessions/{sessionId}/log/{entryId}                                what the session said, in order
 */

/** A device counts as online when its heartbeat is newer than this. */
export const ONLINE_MS = 90_000;
export const HEARTBEAT_MS = 30_000;
/** Commands and log entries are kept this long; set a Firestore TTL policy on `expireAt`. */
export const KEEP_DAYS = 7;
/** A prompt is cut to this many characters: room for a pull request's diff. */
export const MAX_PROMPT = 70_000;
/** A log entry stays far below the 1 MiB limit of a Firestore document. */
export const MAX_ENTRY_JSON = 200_000;
export const MAX_NAME = 80;
/** Text events are merged for this long before one write. */
export const FLUSH_MS = 400;
/** How often a log entry is tried before its turn counts as failed. */
export const LOG_TRIES = 6;

export type CommandType = 'message' | 'approval' | 'cancel' | 'createSession';
export type CommandStatus = 'pending' | 'running' | 'done' | 'error';
export type Decision = 'approve' | 'deny' | 'remember';

export interface RelayDevice {
	id: string;
	name: string;
	platform: string;
	agentName: string;
	allowRemoteApprovals: boolean;
	/** ms since epoch of the last heartbeat, 0 when unknown. */
	lastSeen: number;
	/** The same for all agents of one computer (@wawjs/waw-code-device). */
	machineId?: string;
	/** The model that new sessions run on; missing for an older device. */
	model?: string;
	/** The longest prompt the device takes; also says it lets another device refuse an approval. */
	maxPrompt?: number;
	/** The limits of the account behind the agent, as JSON (`parseUsage`). */
	usage?: string;
}

export interface RelayCommand {
	id: string;
	type: CommandType;
	status: CommandStatus;
	sessionId?: string;
	text?: string;
	callId?: string;
	decision?: Decision;
	error?: string;
	resultSessionId?: string;
}

/** What a remote device sends (the store adds id, status and times). */
export type NewCommand = Pick<RelayCommand, 'type' | 'sessionId' | 'text' | 'callId' | 'decision'>;

export interface RelaySessionInfo {
	id: string;
	title: string;
	/** ms since epoch. */
	updatedAt: number;
}

/** One line of a session's log: the user's prompt or one event of the agent (as JSON). */
export interface LogEntry {
	id: string;
	/** Orders the log: milliseconds times 1000 plus a counter. */
	n: number;
	kind: 'user' | 'event';
	/** The event type (`done`, `text`, ...), kept apart so a log can be read without parsing. */
	type?: string;
	text?: string;
	json?: string;
}

export type NewLogEntry = Pick<LogEntry, 'n' | 'kind' | 'type' | 'text' | 'json'>;

export interface PendingApproval {
	sessionId: string;
	callId: string;
	tool: string;
	summary: string;
	access: string[];
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const TYPES: readonly CommandType[] = ['message', 'approval', 'cancel', 'createSession'];
const DECISIONS: readonly Decision[] = ['approve', 'deny', 'remember'];

export const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

export function newId(prefix: string): string {
	const random = Math.random().toString(36).slice(2, 10);

	return `${prefix}${Date.now().toString(36)}${random}`.slice(0, 64);
}

export const cleanName = (value: string) => value.trim().slice(0, MAX_NAME);

export const expireAt = (now = Date.now()) => new Date(now + KEEP_DAYS * 86_400_000);

export const isOnline = (device: Pick<RelayDevice, 'lastSeen'>, now = Date.now()) =>
	device.lastSeen > 0 && now - device.lastSeen < ONLINE_MS;

/** One computer or server with all the agents it offers. */
export interface Machine {
	id: string;
	name: string;
	online: boolean;
	/** Another member's, shared with an organization: only its local models. */
	shared?: boolean;
	agents: (RelayDevice & { online: boolean })[];
	/** The organization it is shared with; not there for the account's own computers. */
	organization?: { id: string; name: string };
	/** Where the sessions of a shared computer are, whichever models it has ready now. */
	sessions?: RelayDevice & { online: boolean };
}

/** The account's devices as computers, without the one `ownId` stands for; those online come first. */
export function groupMachines(devices: readonly RelayDevice[], ownId: string, now = Date.now()): Machine[] {
	const machines = new Map<string, Machine>();

	for (const device of devices) {
		if (device.id === ownId) {
			continue;
		}

		const id = device.machineId || device.id;
		const machine = machines.get(id) ?? { id, name: device.name, online: false, agents: [] };
		const online = isOnline(device, now);

		machine.agents.push({ ...device, online });
		machine.online ||= online;
		machines.set(id, machine);
	}

	for (const machine of machines.values()) {
		machine.agents.sort((a, b) => a.agentName.localeCompare(b.agentName));
	}

	return [...machines.values()].sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
}

/** Starts the id of a computer that is known only by its address. */
const OTHER_COMPUTER = 'host-';

/** True for a computer with waw-code-device on it: that has an id of its own. */
export const hasDevicePackage = (machineId: string | undefined) => !!machineId && !machineId.startsWith(OTHER_COMPUTER);

/**
 * The id of the other computer that an agent's address points to; empty for this one. A hash of its host: the same in
 * every browser and for every member, so who did a task is known everywhere, without the address itself.
 */
export function otherComputer(url: string): string {
	try {
		const { hostname } = new URL(url);

		return ['127.0.0.1', 'localhost', '[::1]'].includes(hostname) ? '' : OTHER_COMPUTER + textHash(hostname);
	} catch {
		return '';
	}
}

/** A readable default name for this device, such as "Windows computer". */
export function defaultDeviceName(userAgent: string, isDesktopApp: boolean): string {
	const system = /Windows/i.test(userAgent)
		? 'Windows'
		: /Android/i.test(userAgent)
			? 'Android'
			: /iPhone|iPad|iOS/i.test(userAgent)
				? 'iOS'
				: /Mac OS X|Macintosh/i.test(userAgent)
					? 'macOS'
					: /Linux|X11/i.test(userAgent)
						? 'Linux'
						: 'Device';

	return `${system} ${isDesktopApp ? 'app' : 'browser'}`;
}

/**
 * Reads a command document. The host trusts nothing in it: an unknown type, a bad id or a missing
 * piece gives null and the command is refused.
 */
export function parseCommand(id: string, data: Record<string, unknown>): RelayCommand | null {
	const type = data['type'];
	const status = data['status'];

	if (!isId(id) || !TYPES.includes(type as CommandType)) {
		return null;
	}

	const command: RelayCommand = {
		id,
		type: type as CommandType,
		status: ['pending', 'running', 'done', 'error'].includes(status as string)
			? (status as CommandStatus)
			: 'pending',
	};
	const sessionId = data['sessionId'];
	const text = data['text'];
	const callId = data['callId'];
	const decision = data['decision'];

	if (sessionId !== undefined) {
		if (!isId(sessionId)) {
			return null;
		}

		command.sessionId = sessionId;
	}

	if (typeof text === 'string') {
		command.text = text.slice(0, MAX_PROMPT);
	}

	if (callId !== undefined) {
		if (!isId(callId)) {
			return null;
		}

		command.callId = callId;
	}

	if (DECISIONS.includes(decision as Decision)) {
		command.decision = decision as Decision;
	}

	// What the host answered, for the device that asked.
	if (typeof data['error'] === 'string') {
		command.error = data['error'].slice(0, 300);
	}

	if (isId(data['resultSessionId'])) {
		command.resultSessionId = data['resultSessionId'];
	}

	if (command.type !== 'createSession' && !command.sessionId) {
		return null;
	}

	if (command.type === 'message' && !command.text?.trim()) {
		return null;
	}

	if (command.type === 'approval' && (!command.callId || !command.decision)) {
		return null;
	}

	return command;
}

/** Cuts the parts of an event that can be huge (a tool result) so one entry fits a Firestore document. */
export function shrinkEvent(event: Event, max = MAX_ENTRY_JSON): string {
	const json = JSON.stringify(event);

	if (json.length <= max) {
		return json;
	}

	if (event.type === 'tool_result') {
		const room = Math.max(1000, max - 2000);
		const output = event.output.slice(0, room);

		return JSON.stringify({ ...event, output: `${output}\n... (cut: the result was too long to relay)` });
	}

	if (event.type === 'text') {
		return JSON.stringify({ ...event, delta: event.delta.slice(0, max - 2000) });
	}

	return JSON.stringify({
		schemaVersion: event.schemaVersion,
		sessionId: event.sessionId,
		seq: event.seq,
		type: 'error',
		code: 'internal',
		message: 'An event was too large to relay.',
	});
}

/** Merges neighbouring text events of one message, so a long reply is a few writes, not hundreds. */
export function coalesce(events: Event[]): Event[] {
	const merged: Event[] = [];

	for (const event of events) {
		const last = merged[merged.length - 1];

		if (last?.type === 'text' && event.type === 'text') {
			merged[merged.length - 1] = { ...last, delta: last.delta + event.delta };
		} else {
			merged.push(event);
		}
	}

	return merged;
}

/** Builds what a remote screen shows from a session's log. */
export function transcriptFromLog(entries: LogEntry[]): Transcript {
	let transcript = emptyTranscript;

	for (const entry of [...entries].sort((a, b) => a.n - b.n)) {
		if (entry.kind === 'user') {
			transcript = addUserMessage(transcript, entry.text ?? '');
			continue;
		}

		try {
			transcript = applyEvent(transcript, JSON.parse(entry.json ?? '') as Event);
		} catch {
			// A damaged entry is skipped; the rest of the log still reads.
		}
	}

	return transcript;
}

const BUSY_ERROR = /already running a turn/i;

/** The agent refuses a prompt while it still answers the last one; that is not a failure to show raw. */
export function isBusyError(message: string): boolean {
	return BUSY_ERROR.test(message);
}

/**
 * What a remote screen lists: the refusal of a prompt sent during a running turn becomes a plain
 * line, and the "turn did not finish" mark that follows it is dropped (the first turn goes on).
 */
export function visibleItems(items: Transcript['items']): Transcript['items'] {
	const visible: Transcript['items'] = [];
	let afterBusy = false;

	for (const item of items) {
		if (item.kind === 'error' && isBusyError(item.message)) {
			visible.push({ ...item, message: 'The agent is still answering the previous message. Wait for the reply.' });
			afterBusy = true;
			continue;
		}

		if (item.kind === 'stop' && afterBusy) {
			afterBusy = false;
			continue;
		}

		afterBusy = false;
		visible.push(item);
	}

	return visible;
}

/** True while the last turn in the log has not ended: a `done` event closes it. */
export function turnRunning(entries: LogEntry[]): boolean {
	const sorted = [...entries].sort((a, b) => a.n - b.n);
	let running = false;

	for (const entry of sorted) {
		if (entry.kind === 'user') {
			running = true;
		} else if (entry.type === 'done') {
			running = false;
		}
	}

	return running;
}

/** What a remote screen shows about a command it sent, from the command as the host last wrote it. */
export interface CommandOutcome {
	/** A line while the command waits for the host; empty once the host has it. */
	notice: string;
	/** Why the host could not run it; empty unless it failed. */
	failure: string;
	/** The host has answered (or the command is gone): stop watching. */
	finished: boolean;
}

export function commandOutcome(command: Pick<RelayCommand, 'status' | 'error'> | null): CommandOutcome {
	if (!command) {
		return { notice: '', failure: '', finished: true };
	}

	switch (command.status) {
		case 'pending':
			return { notice: 'Sent. Waiting for the device.', failure: '', finished: false };
		case 'running':
			return { notice: '', failure: '', finished: false };
		case 'error':
			return { notice: '', failure: command.error || 'The device could not run it.', finished: true };
		default:
			return { notice: '', failure: '', finished: true };
	}
}

/** Where people get the desktop app, which installs and runs the agent without a terminal. */
export const DESKTOP_DOWNLOAD_URL = 'https://github.com/WebArtWork/code.webart.work/releases/latest';

/** The Windows installer of the newest release: its file name is fixed in electron-builder.config.js. */
export const WINDOWS_DOWNLOAD_URL =
	'https://github.com/WebArtWork/code.webart.work/releases/latest/download/wawCode-Setup.exe';

/**
 * Whether this device shares its agent, from what it saved. The desktop app shares by default (its
 * agent is installed there, and approvals stay at the computer); a browser asks first.
 */
export const defaultSharing = (saved: string, isDesktopApp: boolean): boolean =>
	saved === '1' || (saved === '' && isDesktopApp);

/** Ids for `in` queries, which take 30 at most. */
export function idParts(ids: string[], size = 30): string[][] {
	const all = [...new Set(ids)];

	return Array.from({ length: Math.ceil(all.length / size) }, (_, index) => all.slice(index * size, (index + 1) * size));
}
