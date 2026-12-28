import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID, Service, signal } from '@angular/core';
import { missingRepositories } from './github.utils';
import { environment } from '../../../environments/environment';

interface Memory {
	accounts: string[];
	repositories: Record<string, string[]>;
}

/**
 * What earlier versions kept on this device: the GitHub organizations and profiles, until `GithubAccountsService` has
 * moved them into the person's profile, and the repositories, until `ProjectRepositoriesService` has copied them into
 * their project.
 */
@Service()
export class GithubMemoryService {
	private readonly _isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
	private readonly _key = `${environment.appId}.github`;
	private readonly _memory = signal<Memory>(this._read());

	accounts(): string[] {
		return this._memory().accounts;
	}

	repositories(projectId: string): string[] {
		return this._memory().repositories[projectId] ?? [];
	}

	forgetAccounts(gone: readonly string[]): void {
		const left = this.accounts().filter((item) => !gone.some((name) => name.toLowerCase() === item.toLowerCase()));

		if (left.length !== this.accounts().length) {
			this._write({ ...this._memory(), accounts: left });
		}
	}

	removeRepository(projectId: string, repository: string): void {
		this.forgetRepositories(projectId, [repository]);
	}

	forgetRepositories(projectId: string, gone: readonly string[]): void {
		const { [projectId]: list = [], ...others } = this._memory().repositories;
		// GitHub does not tell upper and lower case apart.
		const left = missingRepositories(gone, list);

		if (left.length !== list.length) {
			this._write({ ...this._memory(), repositories: { ...others, ...(left.length ? { [projectId]: left } : {}) } });
		}
	}

	private _read(): Memory {
		const empty: Memory = { accounts: [], repositories: {} };

		if (!this._isBrowser) {
			return empty;
		}

		try {
			return { ...empty, ...(JSON.parse(localStorage.getItem(this._key) ?? '{}') as Partial<Memory>) };
		} catch {
			return empty;
		}
	}

	private _write(memory: Memory): void {
		this._memory.set(memory);

		try {
			localStorage.setItem(this._key, JSON.stringify(memory));
		} catch {
			// Private mode: the choice lasts until the page closes.
		}
	}
}
