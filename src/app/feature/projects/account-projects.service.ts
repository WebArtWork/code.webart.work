import { isPlatformBrowser } from '@angular/common';
import { computed, effect, inject, PLATFORM_ID, Service, signal, untracked } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { addProject, addProjectSession, changeRepositories, deleteProject, nameProjectSession, renameProject, watchProjects, type ProjectOwner } from './account-projects.api';
import { cleanProjectName, type AccountProject } from './account-projects.utils';

const LOAD_ERROR = 'Projects could not be loaded. Check the connection and reload.';

/** The signed-in account's projects and those of its organizations, live from Firestore. They need no agent. */
@Service()
export class AccountProjectsService {
	private readonly _auth = inject(AuthService);
	private readonly _organizations = inject(OrganizationsService);
	private readonly _own = signal<AccountProject[] | null>(null);
	/** Each organization's projects, by its id. */
	private readonly _shared = signal<Record<string, AccountProject[]>>({});
	/** Every list has answered once, so a project that is not there is really gone. */
	private readonly _ready = signal(false);
	private _stop: (() => void) | null = null;
	private readonly _stops = new Map<string, () => void>();
	/** As text, so that a new member does not restart the listeners. */
	private readonly _orgIds = computed(() => this._organizations.organizations()?.map((item) => item.id).sort().join(' ') ?? null);

	/** null while loading. */
	readonly projects = computed<AccountProject[] | null>(() => {
		const own = this._own();
		const ids = this._orgIds();

		if (own === null || ids === null) {
			return null;
		}

		const lists = ids.split(' ').filter(Boolean).map((id) => this._shared()[id]);

		if (!this._ready() && lists.some((list) => !list)) {
			return null;
		}

		return [...own, ...lists.flatMap((list) => list ?? [])].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
	});
	readonly error = signal('');

	constructor() {
		if (!isPlatformBrowser(inject(PLATFORM_ID))) {
			return;
		}

		effect(() => {
			const uid = this._auth.account()?.uid;

			untracked(() => void this._listen(uid));
		});

		effect(() => {
			const ids = this._orgIds();

			untracked(() => this._listenShared(ids?.split(' ').filter(Boolean) ?? []));
		});

		effect(() => {
			if (this.projects()) {
				untracked(() => this._ready.set(true));
			}
		});
	}

	/** Creates a project, the account's or an organization's, and gives its id. Empty when there is no name or nobody is signed in. */
	async create(name: string, orgId = ''): Promise<string> {
		const uid = this._auth.account()?.uid;
		const clean = cleanProjectName(name);

		return uid && clean ? addProject(orgId ? { orgId } : { uid }, clean) : '';
	}

	/** Where a session opens: in its project's second column, or on its own page. */
	sessionLink(sessionId: string): string[] {
		const project = this.projects()?.find((item) => item.sessionIds.includes(sessionId));

		return project ? ['/project', project.id, 'session', sessionId] : ['/session', sessionId];
	}

	async addSession(id: string, sessionId: string): Promise<void> {
		const uid = this._auth.account()?.uid;

		if (!uid) {
			return;
		}

		// Whose project it is decides where the session is written, so a project still loading is waited for.
		const project = await this._find(id);

		if (!project) {
			throw new Error('The project of the session was not found.');
		}

		await addProjectSession(project.orgId ? { orgId: project.orgId } : { uid }, id, sessionId);
	}

	async nameSession(project: AccountProject, sessionId: string, name: string): Promise<void> {
		const uid = this._auth.account()?.uid;

		if (!uid) {
			throw new Error('Sign in first.');
		}

		await nameProjectSession(project.orgId ? { orgId: project.orgId } : { uid }, project.id, sessionId, name);
	}

	addRepositories(id: string, repositories: readonly string[]): Promise<void> {
		return this._changeRepositories(id, { add: repositories });
	}

	removeRepositories(id: string, repositories: readonly string[]): Promise<void> {
		return this._changeRepositories(id, { remove: repositories });
	}

	private async _changeRepositories(id: string, change: Parameters<typeof changeRepositories>[2]): Promise<void> {
		const uid = this._auth.account()?.uid;
		const project = this.projects()?.find((item) => item.id === id);

		if (!uid || !project) {
			throw new Error('The project was not found.');
		}

		await changeRepositories(project.orgId ? { orgId: project.orgId } : { uid }, id, change);
	}

	/** The account's own projects, and those of an organization it owns. */
	canDelete(project: AccountProject): boolean {
		return !project.orgId || this._organizations.organizations()?.find((item) => item.id === project.orgId)?.ownerUid === this._auth.account()?.uid;
	}

	async rename(project: AccountProject, name: string): Promise<void> {
		const uid = this._auth.account()?.uid;
		const clean = cleanProjectName(name);

		if (uid && clean && clean !== project.name) {
			await renameProject(project.orgId ? { orgId: project.orgId } : { uid }, project.id, clean);
		}
	}

	async remove(project: AccountProject): Promise<void> {
		const uid = this._auth.account()?.uid;

		if (uid) {
			await deleteProject(project.orgId ? { orgId: project.orgId } : { uid }, project.id);
		}
	}

	private async _find(id: string, tries = 100): Promise<AccountProject | undefined> {
		for (;;) {
			const project = this.projects()?.find((item) => item.id === id);

			if (project || tries-- <= 0) {
				return project;
			}

			await new Promise((done) => setTimeout(done, 100));
		}
	}

	private _listenShared(ids: string[]) {
		for (const [id, stop] of this._stops) {
			if (!ids.includes(id)) {
				stop();
				this._stops.delete(id);
				this._shared.update(({ [id]: _gone, ...rest }) => rest);
			}
		}

		for (const id of ids.filter((item) => !this._stops.has(item))) {
			// Held until the listener is there, so the same organization is not listened to twice.
			let stopped = false;
			let unsubscribe: (() => void) | undefined;
			const stop = () => {
				stopped = true;
				unsubscribe?.();
			};
			const set = (projects: AccountProject[]) => {
				if (!stopped) {
					this._shared.update((all) => ({ ...all, [id]: projects }));
				}
			};
			const failed = (error: unknown) => {
				console.error(error);
				this.error.set(LOAD_ERROR);
				set([]);
			};

			this._stops.set(id, stop);
			void watchProjects({ orgId: id } satisfies ProjectOwner, set, failed).then((done) => (stopped ? done() : (unsubscribe = done)), failed);
		}
	}

	private async _listen(uid: string | undefined) {
		this._stop?.();
		this._stop = null;
		this._own.set(null);
		this._ready.set(false);
		this.error.set('');

		if (!uid) {
			return;
		}

		const failed = (error: unknown) => {
			console.error(error);
			this.error.set(LOAD_ERROR);
			this._own.set([]);
		};

		try {
			const stop = await watchProjects({ uid }, (projects) => this._own.set(projects), failed);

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
