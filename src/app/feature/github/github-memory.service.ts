import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID, Service, signal } from '@angular/core';
import { environment } from '../../../environments/environment';

interface Memory {
	accounts: string[];
	repositories: Record<string, string[]>;
}

/**
 * The organizations and profiles added by name, and each project's repositories. Kept on this device
 * only: the account's database rules have no place for them yet (webart.work, firestore.rules).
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

	addAccount(name: string): void {
		if (!this.accounts().some((item) => item.toLowerCase() === name.toLowerCase())) {
			this._write({ ...this._memory(), accounts: [...this.accounts(), name] });
		}
	}

	removeAccount(name: string): void {
		this._write({ ...this._memory(), accounts: this.accounts().filter((item) => item !== name) });
	}

	addRepository(projectId: string, repository: string): void {
		if (!this.repositories(projectId).some((item) => item.toLowerCase() === repository.toLowerCase())) {
			this._setRepositories(projectId, [...this.repositories(projectId), repository]);
		}
	}

	removeRepository(projectId: string, repository: string): void {
		this._setRepositories(projectId, this.repositories(projectId).filter((item) => item !== repository));
	}

	private _setRepositories(projectId: string, list: string[]): void {
		this._write({ ...this._memory(), repositories: { ...this._memory().repositories, [projectId]: list } });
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
