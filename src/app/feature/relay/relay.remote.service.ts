import { Service, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { firestoreRelayStore } from './relay.api';
import { RelayHostService } from './relay.host.service';
import { groupMachines, isOnline, type RelayDevice } from './relay.model';
import type { RelayStore, Unsubscribe } from './relay.store';

/** The other side of the relay: the devices of this account and the store to talk to them. */
@Service()
export class RelayRemoteService {
	private readonly _auth = inject(AuthService);
	private readonly _host = inject(RelayHostService);
	private _stop: Unsubscribe | null = null;
	private _store: RelayStore | null = null;
	private _uid = '';

	/** null while loading. */
	readonly devices = signal<RelayDevice[] | null>(null);
	readonly error = signal('');
	/** Re-read each minute so a device that stopped beating goes offline on screen. */
	readonly now = signal(Date.now());
	readonly online = computed(() =>
		(this.devices() ?? []).filter((device) => isOnline(device, this.now())),
	);

	/** The other computers of the account, each with its agents. */
	readonly machines = computed(() => groupMachines(this.devices() ?? [], this._host.deviceId(), this.now()));

	constructor() {
		if (typeof window === 'undefined') {
			return;
		}

		setInterval(() => this.now.set(Date.now()), 20_000);

		effect(() => {
			const uid = this._auth.account()?.uid ?? '';

			untracked(() => void this._listen(uid));
		});
	}

	/** The store for the signed-in account. */
	store(): RelayStore {
		const uid = this._auth.account()?.uid;

		if (!uid) {
			throw new Error('Sign in first.');
		}

		if (!this._store || this._uid !== uid) {
			this._store = firestoreRelayStore(uid);
			this._uid = uid;
		}

		return this._store;
	}

	/** Waits until the devices are known, or cannot be read. */
	async ready(tries = 60): Promise<void> {
		while (this.devices() === null && !this.error() && tries-- > 0) {
			await new Promise((done) => setTimeout(done, 150));
		}
	}

	/** Asks a device for a new session and gives its id. */
	async createSession(deviceId: string): Promise<string> {
		const store = this.store();
		const id = await store.sendCommand(deviceId, { type: 'createSession' });

		return new Promise<string>((resolve, reject) => {
			let stop: Unsubscribe | undefined;
			let ended = false;
			const end = () => {
				ended = true;
				clearTimeout(timer);
				stop?.();
			};
			const fail = (error: unknown) => {
				end();
				reject(error);
			};
			const timer = setTimeout(() => fail(new Error('The device did not answer.')), 30_000);

			store
				.watchCommand(
					deviceId,
					id,
					(command) => {
						if (command?.status === 'done' && command.resultSessionId) {
							end();
							resolve(command.resultSessionId);
						} else if (command?.status === 'error') {
							fail(new Error(command.error ?? 'Failed.'));
						}
					},
					fail,
				)
				.then((unsubscribe) => {
					stop = unsubscribe;

					if (ended) {
						unsubscribe();
					}
				}, fail);
		});
	}

	private async _listen(uid: string) {
		this._stop?.();
		this._stop = null;
		this.devices.set(null);
		this.error.set('');

		if (!uid) {
			return;
		}

		try {
			this._stop = await this.store().watchDevices(
				(devices) => this.devices.set(devices),
				(error) => {
					console.error(error);
					this.error.set('Could not read your devices.');
				},
			);
		} catch (error) {
			console.error(error);
			this.error.set('Could not read your devices.');
		}
	}
}
