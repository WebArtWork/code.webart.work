import type { SessionSummary } from '@wawjs/ai-api-schema';
import type { Project, ProjectGroup } from './project.interface';

/** The longest project name Firestore rules accept. */
export const PROJECT_NAME_MAX = 80;

const _byUpdatedDesc = (a: SessionSummary, b: SessionSummary) =>
	b.updatedAt.localeCompare(a.updatedAt);

/**
 * Splits the agent's sessions into projects and the sessions no project holds yet. Ids a project
 * keeps for sessions the agent no longer has are left out. A session in two projects (possible only
 * after a write from another device raced this one) is shown in the first.
 */
export function groupSessions(
	projects: readonly Project[],
	sessions: readonly SessionSummary[],
): { groups: ProjectGroup[]; unsorted: SessionSummary[] } {
	const byId = new Map(sessions.map((session) => [session.id, session]));
	const placed = new Set<string>();
	const groups = [...projects]
		.sort((a, b) => a.name.localeCompare(b.name))
		.map((project) => ({
			project,
			sessions: project.sessionIds
				.filter((id) => byId.has(id) && !placed.has(id) && placed.add(id))
				.map((id) => byId.get(id)!)
				.sort(_byUpdatedDesc),
		}));
	const unsorted = sessions.filter((session) => !placed.has(session.id)).sort(_byUpdatedDesc);

	return { groups, unsorted };
}

/** Trims a project name and checks its length; returns null when it cannot be saved. */
export function cleanProjectName(name: string): string | null {
	const trimmed = name.trim().replace(/\s+/g, ' ');

	return trimmed.length > 0 && trimmed.length <= PROJECT_NAME_MAX ? trimmed : null;
}
