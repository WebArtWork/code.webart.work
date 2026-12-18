import type { Project, Session, SessionSummary } from '@wawjs/ai-client';

/** The sessions of one project (or of no project, with an empty key) for the sidebar. */
export interface SessionGroup {
	key: string;
	name: string;
	sessions: SessionSummary[];
}

const newestFirst = (a: SessionSummary, b: SessionSummary) => b.updatedAt.localeCompare(a.updatedAt);

/**
 * Sessions grouped for the sidebar: those in no project first, then each project with sessions in
 * the order the agent lists projects (most recently updated first). A search keeps titles that contain it.
 */
export function groupSessions(
	sessions: readonly SessionSummary[],
	projects: readonly Project[],
	search = '',
): SessionGroup[] {
	const query = search.trim().toLowerCase();
	const known = new Set(projects.map((project) => project.id));
	const loose: SessionSummary[] = [];
	const byProject = new Map<string, SessionSummary[]>();

	for (const session of [...sessions].sort(newestFirst)) {
		if (query && !(session.title ?? '').toLowerCase().includes(query)) {
			continue;
		}

		if (session.projectId && known.has(session.projectId)) {
			byProject.set(session.projectId, [...(byProject.get(session.projectId) ?? []), session]);
		} else {
			loose.push(session);
		}
	}

	const groups: SessionGroup[] = loose.length ? [{ key: '', name: '', sessions: loose }] : [];

	for (const project of projects) {
		const inProject = byProject.get(project.id);

		if (inProject) {
			groups.push({ key: project.id, name: project.name, sessions: inProject });
		}
	}

	return groups;
}

/** One tool call of a session, with what came back. */
export interface ActivityItem {
	callId: string;
	tool: string;
	/** The most telling input, shortened: a path, a command, a search. */
	summary: string;
	state: 'done' | 'error' | 'waiting';
}

const SUMMARY_KEYS = ['path', 'command', 'pattern', 'repo', 'name', 'query'];

/** The most telling value of a tool's input, cut to `max` characters. */
export function summarizeInput(input: Record<string, unknown>, max = 80): string {
	const key = SUMMARY_KEYS.find((candidate) => typeof input[candidate] === 'string');
	const value = key ? (input[key] as string) : JSON.stringify(input);
	const flat = value.replace(/\s+/g, ' ').trim();

	return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat === '{}' ? '' : flat;
}

/** The tool calls of a session, newest first: what the agent did, for the side panel. */
export function activityOf(session: Pick<Session, 'messages'> | null, limit = 30): ActivityItem[] {
	const results = new Map<string, boolean>();
	const calls: ActivityItem[] = [];

	for (const message of session?.messages ?? []) {
		for (const part of message.content) {
			if (part.type === 'tool_result') {
				results.set(part.callId, part.isError);
			} else if (part.type === 'tool_call') {
				calls.push({ callId: part.callId, tool: part.tool, summary: summarizeInput(part.input), state: 'waiting' });
			}
		}
	}

	return calls
		.map((call) => (results.has(call.callId) ? { ...call, state: results.get(call.callId) ? ('error' as const) : ('done' as const) } : call))
		.reverse()
		.slice(0, limit);
}

/** "14:05" for today, otherwise a short date, in the given language. */
export function whenLabel(iso: string, now: Date, locale: string): string {
	const date = new Date(iso);

	if (Number.isNaN(date.getTime())) {
		return '';
	}

	const sameDay = date.toDateString() === now.toDateString();

	return sameDay
		? date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
		: date.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

/** The key of the group of pinned sessions (never a project id). */
export const PINNED_KEY = '__pinned__';

/** Pinned sessions first in one group, archived ones hidden unless `showArchived`; empty groups drop out. */
export function applySessionPrefs(
	groups: readonly SessionGroup[],
	pinned: ReadonlySet<string>,
	archived: ReadonlySet<string>,
	showArchived = false,
): SessionGroup[] {
	const visible = groups.map((group) => ({
		...group,
		sessions: group.sessions.filter((session) => showArchived || !archived.has(session.id)),
	}));
	const pins = visible.flatMap((group) => group.sessions).filter((session) => pinned.has(session.id));
	const rest = visible
		.map((group) => ({ ...group, sessions: group.sessions.filter((session) => !pinned.has(session.id)) }))
		.filter((group) => group.sessions.length);

	return pins.length ? [{ key: PINNED_KEY, name: '', sessions: pins }, ...rest] : rest;
}
