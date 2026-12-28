import { parseRepository } from '../github/github.utils';

export const PROJECT_NAME_MAX = 80;
export const SESSION_NAME_MAX = 120;

export interface AccountProject {
	id: string;
	name: string;
	/** The sessions started from this project, on any device. */
	sessionIds: string[];
	/** The names people gave its sessions, by the session's id. */
	sessionNames?: Record<string, string>;
	/** Its GitHub repositories, as "owner/name". */
	repositories: string[];
	/** The organization that shares it; a project without one is the account's own. */
	orgId?: string;
	/** When it last changed, to order the account's and the organizations' projects together. */
	at?: number;
}

/** The name as it is saved: trimmed and cut to what the rules allow. Empty means there is no name. */
export function cleanProjectName(name: string): string {
	return name.trim().slice(0, PROJECT_NAME_MAX).trim();
}

export const cleanSessionName = (name: string): string => name.replace(/\s+/g, ' ').trim().slice(0, SESSION_NAME_MAX).trim();

/** Reads a saved project document; null when it has no name. */
export function toAccountProject(id: string, data: unknown): AccountProject | null {
	const { name, sessionIds, sessionNames, repositories } = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;

	if (typeof name !== 'string' || !name) {
		return null;
	}

	return {
		id,
		name,
		sessionIds: Array.isArray(sessionIds) ? sessionIds.filter((item) => typeof item === 'string') : [],
		...(sessionNames && typeof sessionNames === 'object'
			? { sessionNames: Object.fromEntries(Object.entries(sessionNames).flatMap(([session, value]) => (typeof value === 'string' && cleanSessionName(value) ? [[session, cleanSessionName(value)]] : []))) }
			: {}),
		repositories: Array.isArray(repositories) ? repositories.filter((item) => typeof item === 'string' && !!item && parseRepository(item) === item) : [],
	};
}

/** How many projects the sidebar shows before it leaves some out. */
export const SIDEBAR_PROJECTS = 5;

/** The key of a pinned project in this device's pins, next to the pinned sessions. */
export const projectPin = (id: string) => `project:${id}`;

/**
 * The sidebar's projects, in the order given (the latest work first). Up to 5 all show. With more, the
 * pinned ones show, filled up to 5 with the latest others; more than 5 pinned all show.
 */
export function sidebarProjects(projects: readonly AccountProject[], pins: ReadonlySet<string>): AccountProject[] {
	const pinned = projects.filter((project) => pins.has(projectPin(project.id)));
	let free = Math.max(SIDEBAR_PROJECTS - pinned.length, 0);

	return projects.filter((project) => pins.has(projectPin(project.id)) || free-- > 0);
}
