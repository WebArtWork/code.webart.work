/** How far an issue of a project is, in order (frameworks, ai/roadmap.md, developer workflow). */
export const ISSUE_STATES = ['new', 'planning', 'ready', 'progress', 'review', 'testing', 'approved', 'done'] as const;

export type IssueState = (typeof ISSUE_STATES)[number];

export const ISSUE_STATE_LABELS: Record<IssueState, string> = {
	new: 'New',
	planning: 'Planning',
	ready: 'Ready',
	progress: 'In progress',
	review: 'In review',
	testing: 'Testing',
	approved: 'Approved',
	done: 'Done',
};

/** The saved document of an issue: its repository and number, without the slash a document id cannot have. */
export const issueKey = (repository: string, number: number) => `${repository.replace('/', '~')}~${number}`.toLowerCase();

/** A saved state; anything else, also none, is a new issue. */
export function toIssueState(value: unknown): IssueState {
	return ISSUE_STATES.find((state) => state === value) ?? 'new';
}
