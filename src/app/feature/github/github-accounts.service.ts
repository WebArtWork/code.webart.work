import { inject, Service, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { SettingsService } from '../settings/settings.service';
import { changeGithubAccounts, type GithubAccountsOwner } from './github-accounts.api';
import { GithubMemoryService } from './github-memory.service';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * The GitHub organizations and profiles whose repositories are offered: for a project of an organization they are saved
 * in that organization, for its members, and for a personal one in the person's profile.
 */
@Service()
export class GithubAccountsService {
	private readonly _auth = inject(AuthService);
	private readonly _organizations = inject(OrganizationsService);
	private readonly _settings = inject(SettingsService);
	private readonly _memory = inject(GithubMemoryService);
	private _copying: Promise<void> | null = null;

	readonly error = signal('');

	/** `orgId` is that of the project; '' for a personal one. */
	list(orgId: string): string[] {
		const saved = this._saved(orgId);

		// An earlier version kept them on this device, for all projects: they belong to the person.
		return orgId ? saved : [...saved, ...this._memory.accounts().filter((name) => !saved.some((item) => same(item, name)))];
	}

	/** False when it was not saved. */
	async add(orgId: string, name: string): Promise<boolean> {
		return this._saved(orgId).some((item) => same(item, name)) || this._save(orgId, { add: [name] });
	}

	async remove(orgId: string, name: string): Promise<boolean> {
		const copying = orgId ? null : this._copying;

		if (!orgId) {
			this._memory.forgetAccounts([name]);
			// A copy on its way may still add it, so the removal comes after.
			await copying;
		}

		// Two members may have added it at once, each in their own upper and lower case.
		const spellings = this._saved(orgId).filter((item) => same(item, name));

		return (!copying && !spellings.length) || this._save(orgId, { remove: [...new Set([name, ...spellings])] });
	}

	/** Moves those kept on this device by an earlier version into the profile, once it has been read. */
	copy(): Promise<void> {
		const kept = this._memory.accounts();

		if (this._copying || !kept.length || !this._settings.githubAccounts()) {
			return this._copying ?? Promise.resolve();
		}

		this._copying = this._copy(kept).finally(() => (this._copying = null));

		return this._copying;
	}

	private async _copy(kept: readonly string[]): Promise<void> {
		const missing = kept.filter((name) => !this._saved('').some((item) => same(item, name)));

		try {
			if (missing.length) {
				await changeGithubAccounts(this._owner(''), { add: missing });
			}

			this._memory.forgetAccounts(kept);
		} catch (error) {
			// They stay on this device, and the next visit tries again.
			console.error(error);
		}
	}

	private _saved(orgId: string): string[] {
		return (orgId ? this._organizations.organizations()?.find((item) => item.id === orgId)?.githubAccounts : this._settings.githubAccounts()) ?? [];
	}

	private _owner(orgId: string): GithubAccountsOwner {
		const uid = this._auth.account()?.uid;

		if (!uid) {
			throw new Error('Sign in first.');
		}

		return orgId ? { orgId } : { uid };
	}

	private async _save(orgId: string, change: Parameters<typeof changeGithubAccounts>[1]): Promise<boolean> {
		this.error.set('');

		try {
			await changeGithubAccounts(this._owner(orgId), change);

			return true;
		} catch (error) {
			console.error(error);
			this.error.set('The change was not saved. Try again.');

			return false;
		}
	}
}
