export const PROJECT_NAME_MAX = 80;

export interface AccountProject {
	id: string;
	name: string;
}

/** The name as it is saved: trimmed and cut to what the rules allow. Empty means there is no name. */
export function cleanProjectName(name: string): string {
	return name.trim().slice(0, PROJECT_NAME_MAX).trim();
}

/** Reads a saved project document; null when it has no name. */
export function toAccountProject(id: string, data: unknown): AccountProject | null {
	const name = data && typeof data === 'object' ? (data as Record<string, unknown>)['name'] : null;

	return typeof name === 'string' && name ? { id, name } : null;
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
