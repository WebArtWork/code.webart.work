/** The reviews of a pull request, put together from GitHub's reviews, line comments and conversation. */

export type ReviewState = 'approved' | 'changes' | 'commented' | 'dismissed';

export interface ReviewFinding {
	id: number;
	author: string;
	path: string;
	/** null when the comment is about the whole file or the code has changed since. */
	line: number | null;
	/** The code it points to has changed since. */
	outdated: boolean;
	text: string;
	url: string;
	replies: { id: number; author: string; text: string }[];
}

export interface PullReview {
	id: number;
	author: string;
	state: ReviewState;
	text: string;
	at: string;
	url: string;
	findings: ReviewFinding[];
}

/** What GitHub answers, only the fields used here. A deleted account is null. */
type User = { login: string } | null;

export interface RawReview {
	id: number;
	user: User;
	state: string;
	body: string | null;
	submitted_at?: string;
	html_url: string;
}

export interface RawReviewComment {
	id: number;
	in_reply_to_id?: number;
	pull_request_review_id: number | null;
	user: User;
	path: string;
	line?: number | null;
	subject_type?: string;
	body: string;
	created_at: string;
	html_url: string;
}

export interface RawComment {
	id: number;
	user: User;
	body: string | null;
	created_at: string;
	html_url: string;
}

export const REVIEW_STATE_LABELS: Record<ReviewState, string> = {
	approved: 'Approved',
	changes: 'Changes requested',
	commented: 'Commented',
	dismissed: 'Dismissed',
};

const STATES: Record<string, ReviewState> = {
	APPROVED: 'approved',
	CHANGES_REQUESTED: 'changes',
	COMMENTED: 'commented',
	DISMISSED: 'dismissed',
};

const CODEX = 'chatgpt-codex-connector[bot]';
const DETAILS = /<details\b[^>]*>(?:(?!<details\b)[\s\S])*?<\/details>/gi;
/** Only tags that style text: code such as Promise<string> stays. */
const TAGS = /<\/?(?:sub|sup|br|p|b|i|em|strong|img|div|span|h[1-6])\b[^>]*>/gi;

const author = (user: User) => user?.login.replace(/\[bot\]$/, '') ?? 'ghost';

/**
 * A GitHub comment as plain text: no hidden notes, folded blocks, badges or Markdown marks around words.
 * A description keeps what is in its folded blocks (`unfold`): there it is content, in bot comments it is not.
 */
export function plainText(markdown: string | null, unfold = false): string {
	let text = (markdown ?? '').replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?-->/g, '');

	if (unfold) {
		text = text.replace(/<\/?(?:details|summary)\b[^>]*>/gi, '');
	}

	// Folded blocks can hold others, so the inner ones go first.
	for (let before = ''; before !== text; ) {
		before = text;
		text = text.replace(DETAILS, '');
	}

	return text
		.replace(TAGS, '')
		.replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, alt: string) => alt.replace(/ Badge$/, ''))
		.replace(/\[([^\]]+)\]\((?:https?:)[^)]*\)/g, '$1')
		.replace(/^#{1,6}\s+/gm, '')
		.replace(/\*\*(.+?)\*\*/g, '$1')
		.replace(/^[ \t]+$/gm, '')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** The newest review first, each with its findings and the replies to them. */
export function pullReviews(reviews: readonly RawReview[], comments: readonly RawReviewComment[], conversation: readonly RawComment[]): PullReview[] {
	const findings = (reviewId: number): ReviewFinding[] =>
		comments
			.filter((item) => item.pull_request_review_id === reviewId && !item.in_reply_to_id)
			.map((item) => ({
				id: item.id,
				author: author(item.user),
				path: item.path,
				line: item.line ?? null,
				outdated: !item.line && item.subject_type !== 'file',
				text: plainText(item.body),
				url: item.html_url,
				replies: comments
					.filter((reply) => reply.in_reply_to_id === item.id)
					.map((reply) => ({ id: reply.id, author: author(reply.user), text: plainText(reply.body) })),
			}));

	return [
		...reviews
			.filter((item) => STATES[item.state])
			.map((item) => ({
				id: item.id,
				author: author(item.user),
				state: STATES[item.state],
				text: plainText(item.body),
				at: item.submitted_at ?? '',
				url: item.html_url,
				findings: findings(item.id),
			}))
			// GitHub also makes an empty review for every reply.
			.filter((item) => item.state !== 'commented' || item.text || item.findings.length),
		// Codex answers in the conversation when it has nothing to report.
		...conversation
			.filter((item) => item.user?.login === CODEX && item.body?.includes('codex-review-receipt'))
			.map((item) => ({
				id: item.id,
				author: author(item.user),
				state: 'commented' as const,
				text: plainText(item.body),
				at: item.created_at,
				url: item.html_url,
				findings: [],
			})),
	].sort((a, b) => b.at.localeCompare(a.at));
}
