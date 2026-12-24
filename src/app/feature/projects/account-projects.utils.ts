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
