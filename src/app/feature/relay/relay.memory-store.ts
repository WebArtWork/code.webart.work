import {
	cleanName,
	newId,
	parseCommand,
	type LogEntry,
	type NewCommand,
	type NewLogEntry,
	type RelayCommand,
	type RelayDevice,
	type RelaySessionInfo,
} from './relay.model';
import { DeviceRemoved, type DeviceRecord, type Failure, type RelayStore, type Unsubscribe } from './relay.store';

type Raw = Record<string, unknown>;

/**
 * The relay store in memory, for tests: the same behaviour as Firestore as far as the relay depends on
 * it (live watchers, commands as raw documents, ordered logs). Not used by the app.
 */
export class MemoryRelayStore implements RelayStore {
	readonly devices = new Map<string, RelayDevice>();
	readonly commands = new Map<string, Map<string, Raw>>();
	readonly sessions = new Map<string, Map<string, RelaySessionInfo>>();
	readonly logs = new Map<string, LogEntry[]>();
	now = () => Date.now();
	private readonly _watchers = new Set<() => void>();
	private readonly _listed = new Set<string>();

	private _changed() {
		for (const watcher of [...this._watchers]) {
			watcher();
		}
	}

	private _watch(emit: () => void): Unsubscribe {
		this._watchers.add(emit);
		emit();

		return () => this._watchers.delete(emit);
	}

	async announce(device: DeviceRecord): Promise<void> {
		if (this._listed.has(device.id) && !this.devices.has(device.id)) {
			throw new DeviceRemoved();
		}

		this._listed.add(device.id);
		this.devices.set(device.id, { ...device, name: cleanName(device.name), lastSeen: this.now() });
		this._changed();
	}

	async removeDevice(deviceId: string): Promise<void> {
		this.devices.delete(deviceId);
		this._changed();
	}

	async watchDevices(onChange: (devices: RelayDevice[]) => void, _onError: Failure): Promise<Unsubscribe> {
		return this._watch(() => onChange([...this.devices.values()]));
	}

	async watchCommands(
		deviceId: string,
		onChange: (commands: RelayCommand[], invalid: string[]) => void,
		_onError: Failure,
	): Promise<Unsubscribe> {
		return this._watch(() => {
			const commands: RelayCommand[] = [];
			const invalid: string[] = [];

			for (const [id, raw] of this.commands.get(deviceId) ?? []) {
				if (raw['status'] !== 'pending' && raw['status'] !== 'running') {
					continue;
				}

				const command = parseCommand(id, raw);

				if (command) {
					commands.push(command);
				} else {
					invalid.push(id);
				}
			}

			onChange(commands, invalid);
		});
	}

	async updateCommand(
		deviceId: string,
		id: string,
		patch: Partial<Pick<RelayCommand, 'status' | 'error' | 'resultSessionId'>>,
	): Promise<void> {
		const raw = this.commands.get(deviceId)?.get(id);

		if (raw) {
			Object.assign(raw, patch);
			this._changed();
		}
	}

	async sendCommand(deviceId: string, command: NewCommand): Promise<string> {
		const id = newId('c');
		const map = this.commands.get(deviceId) ?? new Map<string, Raw>();

		map.set(id, { ...command, status: 'pending' });
		this.commands.set(deviceId, map);
		this._changed();

		return id;
	}

	/** Writes a raw document, as a client with a bad or hostile app could. */
	writeRaw(deviceId: string, id: string, raw: Raw) {
		const map = this.commands.get(deviceId) ?? new Map<string, Raw>();

		map.set(id, raw);
		this.commands.set(deviceId, map);
		this._changed();
	}

	async watchCommand(
		deviceId: string,
		id: string,
		onChange: (command: RelayCommand | null) => void,
		_onError: Failure,
	): Promise<Unsubscribe> {
		return this._watch(() => {
			const raw = this.commands.get(deviceId)?.get(id);

			onChange(raw ? parseCommand(id, raw) : null);
		});
	}

	async upsertSession(deviceId: string, info: { id: string; title?: string }): Promise<void> {
		const map = this.sessions.get(deviceId) ?? new Map<string, RelaySessionInfo>();
		const old = map.get(info.id);

		map.set(info.id, { id: info.id, title: info.title ?? old?.title ?? '', updatedAt: this.now() });
		this.sessions.set(deviceId, map);
		this._changed();
	}

	async watchSessions(
		deviceId: string,
		onChange: (sessions: RelaySessionInfo[]) => void,
		_onError: Failure,
		ids?: string[],
	): Promise<Unsubscribe> {
		return this._watch(() => onChange([...(this.sessions.get(deviceId)?.values() ?? [])].filter((item) => !ids || ids.includes(item.id))));
	}

	async appendLog(deviceId: string, sessionId: string, entries: NewLogEntry[]): Promise<void> {
		const key = `${deviceId}/${sessionId}`;
		const log = this.logs.get(key) ?? [];

		for (const entry of entries) {
			log.push({ id: newId('e'), ...entry });
		}

		this.logs.set(key, log);
		this._changed();
	}

	async watchLog(
		deviceId: string,
		sessionId: string,
		onChange: (entries: LogEntry[]) => void,
		_onError: Failure,
	): Promise<Unsubscribe> {
		return this._watch(() => onChange([...(this.logs.get(`${deviceId}/${sessionId}`) ?? [])].sort((a, b) => a.n - b.n)));
	}
}
