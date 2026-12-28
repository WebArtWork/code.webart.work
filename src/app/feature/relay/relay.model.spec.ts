import type { Event } from '@wawjs/ai-client';
import {
	coalesce,
	commandOutcome,
	defaultSharing,
	defaultDeviceName,
	groupMachines,
	hasDevicePackage,
	idParts,
	isId,
	isOnline,
	MAX_PROMPT,
	ONLINE_MS,
	otherComputer,
	parseCommand,
	shrinkEvent,
	transcriptFromLog,
	turnRunning,
	visibleItems,
	type LogEntry,
} from './relay.model';

const event = (rest: Record<string, unknown>) =>
	({ schemaVersion: '0.2', sessionId: 's_1', seq: 0, ...rest }) as unknown as Event;

describe('relay model', () => {
	it('knows a device is online while its heartbeat is recent', () => {
		expect(isOnline({ lastSeen: 100_000 }, 100_000 + ONLINE_MS - 1)).toBe(true);
		expect(isOnline({ lastSeen: 100_000 }, 100_000 + ONLINE_MS)).toBe(false);
		expect(isOnline({ lastSeen: 0 }, 1)).toBe(false);
	});

	it('accepts plain ids only', () => {
		expect(isId('s_01ab-Z')).toBe(true);
		for (const bad of ['', '../x', 'a b', 'x'.repeat(65), 7, null]) {
			expect(isId(bad)).toBe(false);
		}
	});

	it('names a device by its system', () => {
		expect(defaultDeviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', true)).toBe('Windows app');
		expect(defaultDeviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 17)', false)).toBe('iOS browser');
		expect(defaultDeviceName('', false)).toBe('Device browser');
	});

	describe('parseCommand', () => {
		it('reads the four commands', () => {
			expect(parseCommand('c1', { type: 'createSession', status: 'pending' })).toEqual({ id: 'c1', type: 'createSession', status: 'pending' });
			expect(parseCommand('c2', { type: 'message', sessionId: 's_1', text: 'Hi', status: 'pending' })).toMatchObject({ type: 'message', text: 'Hi' });
			expect(parseCommand('c3', { type: 'cancel', sessionId: 's_1', status: 'pending' })?.type).toBe('cancel');
			expect(parseCommand('c4', { type: 'approval', sessionId: 's_1', callId: 'c_9', decision: 'deny', status: 'pending' })).toMatchObject({ decision: 'deny' });
		});

		it('refuses what it does not know or what is incomplete', () => {
			const refused = [
				{ type: 'deleteSession', sessionId: 's_1' },
				{ type: 'message', sessionId: 's_1' },
				{ type: 'message', sessionId: 's_1', text: '  ' },
				{ type: 'message', text: 'no session' },
				{ type: 'message', sessionId: '../s', text: 'x' },
				{ type: 'approval', sessionId: 's_1', callId: 'c_1' },
				{ type: 'approval', sessionId: 's_1', callId: 'a b', decision: 'approve' },
				{ type: 'cancel' },
			];

			for (const data of refused) {
				expect(parseCommand('c1', data)).toBeNull();
			}

			expect(parseCommand('bad id', { type: 'createSession' })).toBeNull();
		});

		it('cuts a long prompt', () => {
			const command = parseCommand('c1', { type: 'message', sessionId: 's_1', text: 'x'.repeat(MAX_PROMPT + 500) });

			expect(command?.text).toHaveLength(MAX_PROMPT);
		});
	});

	it('shrinks a huge tool result and keeps small events as they are', () => {
		const small = event({ type: 'text', delta: 'hi' });

		expect(shrinkEvent(small)).toBe(JSON.stringify(small));

		const big = event({ type: 'tool_result', callId: 'c_1', output: 'o'.repeat(50_000), isError: false });
		const json = shrinkEvent(big, 10_000);

		expect(json.length).toBeLessThanOrEqual(10_000);
		expect(JSON.parse(json).output).toContain('too long to relay');
	});

	it('merges neighbouring text events only', () => {
		const events = [
			event({ type: 'text', delta: 'a' }),
			event({ type: 'text', delta: 'b' }),
			event({ type: 'tool_call', callId: 'c_1', tool: 't', input: {}, needsApproval: false }),
			event({ type: 'text', delta: 'c' }),
		];
		const merged = coalesce(events);

		expect(merged.map((e) => e.type)).toEqual(['text', 'tool_call', 'text']);
		expect(merged[0]).toMatchObject({ delta: 'ab' });
	});

	it('builds a transcript from a log, in order, and skips damaged entries', () => {
		const entries: LogEntry[] = [
			{ id: 'b', n: 2, kind: 'event', type: 'message_start', json: JSON.stringify(event({ type: 'message_start', messageId: 'm_1' })) },
			{ id: 'a', n: 1, kind: 'user', text: 'Hello' },
			{ id: 'x', n: 3, kind: 'event', type: 'text', json: '{broken' },
			{ id: 'c', n: 4, kind: 'event', type: 'text', json: JSON.stringify(event({ type: 'text', delta: 'Hi!' })) },
		];
		const transcript = transcriptFromLog(entries);

		expect(transcript.items.map((item) => item.kind)).toEqual(['user', 'text']);
		expect(turnRunning(entries)).toBe(true);
		expect(turnRunning([...entries, { id: 'd', n: 5, kind: 'event', type: 'done', json: JSON.stringify(event({ type: 'done', stopReason: 'end' })) }])).toBe(false);
		expect(turnRunning([])).toBe(false);
	});

	it('tells a remote screen where its command is', () => {
		expect(commandOutcome({ status: 'pending' })).toEqual({
			notice: 'Sent. Waiting for the device.',
			failure: '',
			finished: false,
		});
		expect(commandOutcome({ status: 'running' })).toEqual({ notice: '', failure: '', finished: false });
		expect(commandOutcome({ status: 'done' })).toEqual({ notice: '', failure: '', finished: true });
		expect(commandOutcome(null)).toEqual({ notice: '', failure: '', finished: true });
		expect(commandOutcome({ status: 'error', error: 'No agent' })).toEqual({
			notice: '',
			failure: 'No agent',
			finished: true,
		});
		expect(commandOutcome({ status: 'error' }).failure).toBe('The device could not run it.');
	});

	it('shares by default in the desktop app only, and keeps what the person chose', () => {
		expect(defaultSharing('', true)).toBe(true);
		expect(defaultSharing('', false)).toBe(false);
		expect(defaultSharing('0', true)).toBe(false);
		expect(defaultSharing('1', false)).toBe(true);
	});
});

describe('visibleItems', () => {
	it('shows a prompt refused during a running turn as a plain line and drops the failed mark after it', () => {
		const items = [
			{ kind: 'user', key: 'u', text: 'one' },
			{ kind: 'error', key: 'e', code: 'busy', message: 'Session s_1 is already running a turn.' },
			{ kind: 'stop', key: 's', reason: 'error' },
		] as never;
		const shown = visibleItems(items);

		expect(shown.map((item) => item.kind)).toEqual(['user', 'error']);
		expect(shown[1]).toMatchObject({ message: 'The agent is still answering the previous message. Wait for the reply.' });
	});

	it('keeps other errors and stop marks as they are', () => {
		const items = [
			{ kind: 'error', key: 'e', code: 'x', message: 'Boom' },
			{ kind: 'stop', key: 's', reason: 'error' },
		] as never;

		expect(visibleItems(items)).toEqual(items);
	});
});

describe('groupMachines', () => {
	const device = (id: string, name: string, agentName: string, lastSeen: number, machineId?: string) => ({
		id, name, agentName, lastSeen, platform: '', allowRemoteApprovals: false, ...(machineId ? { machineId } : {}),
	});

	it('puts the agents of one computer together, online ones first, without this device', () => {
		const now = 1_000_000;
		const machines = groupMachines(
			[
				device('own', 'Browser', 'wawCode', now),
				device('old', 'Attic', 'wawCode', 1),
				device('b', 'Server', 'Codex: Work', now, 'm1'),
				device('a', 'Server', 'Claude: Me', now - ONLINE_MS, 'm1'),
			],
			'own',
			now,
		);

		expect(machines.map((machine) => [machine.name, machine.online])).toEqual([['Server', true], ['Attic', false]]);
		expect(machines[0].agents.map((agent) => [agent.agentName, agent.online])).toEqual([['Claude: Me', false], ['Codex: Work', true]]);
	});
});

describe('idParts', () => {
	it('splits ids for queries and keeps all of them', () => {
		const ids = Array.from({ length: 310 }, (_, index) => `s${index}`);

		expect(idParts([])).toEqual([]);
		expect(idParts(['a', 'a', 'b'])).toEqual([['a', 'b']]);
		expect(idParts(ids)).toHaveLength(11);
		expect(idParts(ids).flat()).toEqual(ids);
	});
});

describe('computers known by their address', () => {
	it('are other computers unless the address is this one', () => {
		expect(['http://127.0.0.1:53100', 'http://localhost:1', 'http://[::1]:2', 'nonsense'].map(otherComputer)).toEqual(['', '', '', '']);
		const id = otherComputer('https://agent.example.com:8443/x');

		// The same in every browser: nothing is made up or remembered.
		expect(id).toBe(otherComputer('https://agent.example.com'));
		expect(id).not.toBe(otherComputer('https://other.example.com'));
		expect(id).not.toContain('example');
	});

	it('do not count as computers with waw-code-device', () => {
		expect([otherComputer('http://10.0.0.5:1'), undefined, 'm1'].map(hasDevicePackage)).toEqual([false, false, true]);
	});
});
