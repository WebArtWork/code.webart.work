import type {
	LogEntry,
	NewCommand,
	NewLogEntry,
	RelayCommand,
	RelayDevice,
	RelaySessionInfo,
} from './relay.model';

export type Unsubscribe = () => void;
export type Failure = (error: unknown) => void;

/** What a host announces about itself (the store adds the heartbeat time). */
export type DeviceRecord = Omit<RelayDevice, 'lastSeen'>;

/** The device was taken off the list by another device of the account. */
export class DeviceRemoved extends Error {
	constructor() {
		super('This device was removed from the account.');
	}
}

/**
 * Where the relay keeps its data. Firestore is the real one (`relay.api.ts`); the tests use a memory
 * one. Everything is scoped to the signed-in account when the store is created.
 */
export interface RelayStore {
	/** Lists the device and stamps the heartbeat. Throws DeviceRemoved when another device removed it since. */
	announce(device: DeviceRecord): Promise<void>;
	removeDevice(deviceId: string): Promise<void>;
	watchDevices(onChange: (devices: RelayDevice[]) => void, onError: Failure): Promise<Unsubscribe>;

	/** Host: commands waiting or running. `invalid` holds ids of documents that are not valid commands. */
	watchCommands(
		deviceId: string,
		onChange: (commands: RelayCommand[], invalid: string[]) => void,
		onError: Failure,
	): Promise<Unsubscribe>;
	updateCommand(
		deviceId: string,
		id: string,
		patch: Partial<Pick<RelayCommand, 'status' | 'error' | 'resultSessionId'>>,
	): Promise<void>;

	/** Remote: ask a host to do something; returns the command id. */
	sendCommand(deviceId: string, command: NewCommand): Promise<string>;
	watchCommand(
		deviceId: string,
		id: string,
		onChange: (command: RelayCommand | null) => void,
		onError: Failure,
	): Promise<Unsubscribe>;

	/** Host: records a session the relay carries. A title is written only when given. */
	upsertSession(deviceId: string, info: { id: string; title?: string }): Promise<void>;
	/** The device's latest sessions, or with `ids` those of them that it still has, however old. */
	watchSessions(
		deviceId: string,
		onChange: (sessions: RelaySessionInfo[]) => void,
		onError: Failure,
		ids?: string[],
	): Promise<Unsubscribe>;

	appendLog(deviceId: string, sessionId: string, entries: NewLogEntry[]): Promise<void>;
	watchLog(
		deviceId: string,
		sessionId: string,
		onChange: (entries: LogEntry[]) => void,
		onError: Failure,
	): Promise<Unsubscribe>;
}
