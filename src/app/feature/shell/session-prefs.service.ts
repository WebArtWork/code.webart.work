import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID, Service, signal } from '@angular/core';
import { environment } from '../../../environments/environment';

/**
 * Which sessions this device keeps pinned or archived. The agent has no such fields (it keeps titles and
 * projects), so the choice lives in this device's localStorage and is never synced or committed.
 */
@Service()
export class SessionPrefsService {
	private readonly _isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
	private readonly _key = `${environment.appId}.sessionPrefs`;

	readonly pinned = signal<ReadonlySet<string>>(new Set());
	readonly archived = signal<ReadonlySet<string>>(new Set());

	constructor() {
		if (!this._isBrowser) {
			return;
		}

		try {
			const saved = JSON.parse(localStorage.getItem(this._key) ?? '{}') as { pinned?: string[]; archived?: string[] };

			this.pinned.set(new Set(saved.pinned ?? []));
			this.archived.set(new Set(saved.archived ?? []));
		} catch {
			// Nothing saved, or private mode: start empty.
		}
	}

	togglePinned(id: string): void {
		this.pinned.set(toggled(this.pinned(), id));
		this._write();
	}

	toggleArchived(id: string): void {
		this.archived.set(toggled(this.archived(), id));
		this._write();
	}

	/** Drops a deleted session from both lists. */
	forget(id: string): void {
		this.pinned.set(without(this.pinned(), id));
		this.archived.set(without(this.archived(), id));
		this._write();
	}

	private _write(): void {
		try {
			localStorage.setItem(this._key, JSON.stringify({ pinned: [...this.pinned()], archived: [...this.archived()] }));
		} catch {
			// Private mode: the choice lasts until the page closes.
		}
	}
}

function toggled(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
	return set.has(id) ? without(set, id) : new Set([...set, id]);
}

function without(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
	return new Set([...set].filter((item) => item !== id));
}
