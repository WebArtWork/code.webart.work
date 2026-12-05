import { isPlatformBrowser } from '@angular/common';
import { effect, inject, PLATFORM_ID, Service, signal, untracked } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { removeAgent, saveAgent, watchSavedAgents } from './saved-agents.api';
import type { SavedAgent } from './saved-agents.interface';
import { sortSavedAgents } from './saved-agents.utils';

/** The signed-in account's saved agent addresses, live from Firestore. */
@Service()
export class SavedAgentsService {
	private readonly _auth = inject(AuthService);
	private readonly _agents = signal<SavedAgent[] | null>(null);
	private _stop: (() => void) | null = null;

	/** null while loading. */
	readonly agents = this._agents.asReadonly();
	readonly error = signal('');

	constructor() {
		if (!isPlatformBrowser(inject(PLATFORM_ID))) {
			return;
		}

		effect(() => {
			const uid = this._auth.account()?.uid;

			untracked(() => void this._listen(uid));
		});
	}

	/** Remembers an address the user just connected to. A failure only costs the shortcut. */
	async remember(url: string, name: string): Promise<void> {
		const uid = this._auth.account()?.uid;

		if (!uid) {
			return;
		}

		try {
			await saveAgent(uid, url, name);
		} catch (error) {
			console.error(error);
		}
	}

	async remove(id: string): Promise<void> {
		const uid = this._auth.account()?.uid;

		if (uid) {
			await removeAgent(uid, id);
		}
	}

	private async _listen(uid: string | undefined) {
		this._stop?.();
		this._stop = null;
		this._agents.set(null);
		this.error.set('');

		if (!uid) {
			return;
		}

		try {
			const stop = await watchSavedAgents(
				uid,
				(agents) => this._agents.set(sortSavedAgents(agents)),
				(error) => {
					console.error(error);
					this.error.set(
						'Saved agents could not be loaded. Check the connection and reload.',
					);
					this._agents.set([]);
				},
			);

			if (uid !== this._auth.account()?.uid) {
				stop();
				return;
			}

			this._stop = stop;
		} catch (error) {
			console.error(error);
			this.error.set('Saved agents could not be loaded. Check the connection and reload.');
			this._agents.set([]);
		}
	}
}
