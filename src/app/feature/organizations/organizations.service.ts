import { isPlatformBrowser } from '@angular/common';
import { effect, inject, PLATFORM_ID, Service, signal, untracked } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import * as api from './organizations.api';
import { cleanEmail, cleanName, MEMBER_LIMIT, type Organization, type OrganizationDevice } from './organizations.utils';

const LOAD_ERROR = 'Organizations could not be loaded. Check the connection and reload.';
const SAVE_ERROR = 'The change was not saved. Try again.';

/** The organizations the signed-in account is a member of, live from Firestore. */
@Service()
export class OrganizationsService {
	private readonly _auth = inject(AuthService);
	private readonly _organizations = signal<Organization[] | null>(null);
	private _stop: (() => void) | null = null;
	private _email = '';

	/** null while loading. */
	readonly organizations = this._organizations.asReadonly();
	readonly error = signal('');

	constructor() {
		if (!isPlatformBrowser(inject(PLATFORM_ID))) {
			return;
		}

		effect(() => {
			const email = this._auth.account()?.email ?? '';

			untracked(() => void this._listen(email));
		});
	}

	/** The new organization's id; empty when there is no name or it was not saved. */
	async create(name: string): Promise<string> {
		const account = this._auth.account();
		const clean = cleanName(name);
		let id = '';

		await this._save(!!account?.email && !!clean, async () => {
			id = await api.createOrganization(account!.uid, account!.email, clean);
		});

		return id;
	}

	rename(item: Organization, name: string): Promise<boolean> {
		const clean = cleanName(name);

		return this._save(!!clean, () => api.renameOrganization(item.id, clean));
	}

	addMember(item: Organization, value: string): Promise<boolean> {
		const email = cleanEmail(value);

		return this._save(!!email && item.members.length < MEMBER_LIMIT, () => api.addMember(item.id, email));
	}

	removeMember(item: Organization, email: string): Promise<boolean> {
		return this._save(email !== item.ownerEmail, () => api.removeMember(item.id, email));
	}

	remove(item: Organization): Promise<boolean> {
		return this._save(true, () => api.deleteOrganization(item.id));
	}

	watchDevices(orgId: string, onChange: (devices: OrganizationDevice[]) => void): Promise<() => void> {
		return api.watchDevices(orgId, onChange, (error) => {
			console.error(error);
			this.error.set(LOAD_ERROR);
		});
	}

	/** Shares the local models of an own computer. The computer adds their names itself; the names of accounts never go there. */
	shareDevice(item: Organization, machine: { id: string; name: string }): Promise<boolean> {
		const account = this._auth.account();

		return this._save(!!account?.email, () =>
			api.shareDevice(item.id, {
				id: `${account!.uid}_${machine.id}`,
				name: machine.name.slice(0, 80),
				agents: [],
				shareModels: true,
				ownerUid: account!.uid,
				ownerEmail: account!.email,
			}),
		);
	}

	unshareDevice(item: Organization, id: string): Promise<boolean> {
		return this._save(true, () => api.unshareDevice(item.id, id));
	}

	private async _save(valid: boolean, write: () => Promise<void>): Promise<boolean> {
		this.error.set('');

		if (!valid) {
			return false;
		}

		try {
			await write();

			return true;
		} catch (error) {
			console.error(error);
			this.error.set(SAVE_ERROR);

			return false;
		}
	}

	private async _listen(email: string) {
		if (email === this._email && this._stop) {
			return;
		}

		this._email = email;
		this._stop?.();
		this._stop = null;
		this._organizations.set(null);
		this.error.set('');

		if (!email) {
			return;
		}

		const failed = (error: unknown) => {
			console.error(error);
			this.error.set(LOAD_ERROR);
			this._organizations.set([]);
		};

		try {
			const stop = await api.watchOrganizations(email, (items) => this._organizations.set(items), failed);

			if (email !== this._email) {
				stop();
				return;
			}

			this._stop = stop;
		} catch (error) {
			failed(error);
		}
	}
}
