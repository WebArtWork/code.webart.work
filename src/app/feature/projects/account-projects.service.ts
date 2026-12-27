import { isPlatformBrowser } from '@angular/common';
import { effect, inject, PLATFORM_ID, Service, signal, untracked } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { addProject, addProjectSession, watchProjects } from './account-projects.api';
import { cleanProjectName, type AccountProject } from './account-projects.utils';

const LOAD_ERROR = 'Projects could not be loaded. Check the connection and reload.';

/** The signed-in account's projects, live from Firestore. They need no agent. */
@Service()
export class AccountProjectsService {
	private readonly _auth = inject(AuthService);
	private readonly _projects = signal<AccountProject[] | null>(null);
	private _stop: (() => void) | null = null;

	/** null while loading. */
	readonly projects = this._projects.asReadonly();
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

	/** Creates a project and gives its id. Empty when there is no name or nobody is signed in. */
	async create(name: string): Promise<string> {
		const uid = this._auth.account()?.uid;
		const clean = cleanProjectName(name);

		return uid && clean ? addProject(uid, clean) : '';
	}

	/** Where a session opens: in its project's second column, or on its own page. */
	sessionLink(sessionId: string): string[] {
		const project = this._projects()?.find((item) => item.sessionIds.includes(sessionId));

		return project ? ['/project', project.id, 'session', sessionId] : ['/session', sessionId];
	}

	async addSession(id: string, sessionId: string): Promise<void> {
		const uid = this._auth.account()?.uid;

		if (uid) {
			await addProjectSession(uid, id, sessionId);
		}
	}

	private async _listen(uid: string | undefined) {
		this._stop?.();
		this._stop = null;
		this._projects.set(null);
		this.error.set('');

		if (!uid) {
			return;
		}

		const failed = (error: unknown) => {
			console.error(error);
			this.error.set(LOAD_ERROR);
			this._projects.set([]);
		};

		try {
			const stop = await watchProjects(uid, (projects) => this._projects.set(projects), failed);

			if (uid !== this._auth.account()?.uid) {
				stop();
				return;
			}

			this._stop = stop;
		} catch (error) {
			failed(error);
		}
	}
}
