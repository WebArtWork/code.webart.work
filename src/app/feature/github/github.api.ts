import { plainText, pullReviews, type PullReview, type RawComment, type RawReview, type RawReviewComment } from './github.reviews';
import { REPOSITORY_LIMIT, searchQueries } from './github.utils';

/** Public GitHub data, read without a token: 10 searches and 60 other requests a minute and an hour. */
const API = 'https://api.github.com';

export interface Repository {
	fullName: string;
	description: string;
}

export interface PullRequest {
	title: string;
	number: number;
	repository: string;
	url: string;
	headSha: string;
}

export interface Issue {
	title: string;
	number: number;
	repository: string;
	url: string;
	comments: number;
	labels: string[];
}

/** What the repositories hold; those that cannot be read without access are named. */
export interface Found<T> {
	items: T[];
	failed: string[];
}

export type ItemState = 'open' | 'draft' | 'merged' | 'closed';

interface Details {
	state: ItemState;
	author: string;
	createdAt: string;
	text: string;
}

export interface PullRequestDetails extends PullRequest, Details {
	from: string;
	into: string;
	additions: number;
	deletions: number;
	files: number;
}

export interface IssueComment {
	id: number;
	author: string;
	at: string;
	url: string;
	text: string;
}

export interface IssueDetails extends Issue, Details {
	thread: IssueComment[];
}

export class GithubError extends Error {}

/** What to tell the person about a failed request. */
export function githubErrorText(error: unknown): string {
	return error instanceof GithubError ? error.message : 'GitHub did not answer. Try again.';
}

async function get<T>(path: string): Promise<T> {
	const response = await fetch(`${API}${path}`, { headers: { Accept: 'application/vnd.github+json' } });

	if (response.ok) {
		return response.json() as Promise<T>;
	}

	throw new GithubError(
		response.status === 403 || response.status === 429
			? 'GitHub limit reached. Try again later.'
			: response.status === 404
				? 'Not found on GitHub.'
				: 'GitHub did not answer. Try again.',
	);
}

/** The account's name as GitHub writes it; fails when there is no such organization or profile. */
export async function findAccount(name: string): Promise<string> {
	return (await get<{ login: string }>(`/users/${encodeURIComponent(name)}`)).login;
}

/** The most recently updated public repositories of all the accounts that match the text. */
export async function searchRepositories(accounts: readonly string[], text: string): Promise<Repository[]> {
	type Item = { full_name: string; description: string | null; updated_at: string };

	const pages = await Promise.all(
		searchQueries(accounts, text).map((query) =>
			get<{ items: Item[] }>(`/search/repositories?q=${encodeURIComponent(query)}&sort=updated&per_page=${REPOSITORY_LIMIT}`),
		),
	);

	return pages
		.flatMap((page) => page.items)
		.sort((a, b) => b.updated_at.localeCompare(a.updated_at))
		.slice(0, REPOSITORY_LIMIT)
		.map((item) => ({ fullName: item.full_name, description: item.description ?? '' }));
}

/** Every page of a list, 100 at a time; ten pages at most, to stay within GitHub's hourly limit. */
async function getAll<T>(path: string): Promise<T[]> {
	const items: T[] = [];

	for (let page = 1; page <= 10; page++) {
		const next = await get<T[]>(`${path}&per_page=100&page=${page}`);

		items.push(...next);

		if (next.length < 100) {
			break;
		}
	}

	return items;
}

async function fromEach<T>(repositories: readonly string[], read: (repository: string) => Promise<T[]>): Promise<Found<T>> {
	const results = await Promise.allSettled(repositories.map(read));

	return {
		items: results.flatMap((result) => (result.status === 'fulfilled' ? result.value : [])),
		failed: repositories.filter((_, index) => results[index].status === 'rejected'),
	};
}

export function openPullRequests(repositories: readonly string[]): Promise<Found<PullRequest>> {
	type Item = { title: string; number: number; html_url: string; head: { sha: string } };

	return fromEach(repositories, async (repository) =>
		(await getAll<Item>(`/repos/${repository}/pulls?state=open`)).map((item) => ({
			title: item.title,
			number: item.number,
			repository,
			url: item.html_url,
			headSha: item.head.sha,
		})),
	);
}

type RawLabel = string | { name?: string };

const labelNames = (labels: readonly RawLabel[]) => labels.map((label) => (typeof label === 'string' ? label : (label.name ?? ''))).filter(Boolean);

/** GitHub lists pull requests among the issues; they are left out. */
export function openIssues(repositories: readonly string[]): Promise<Found<Issue>> {
	type Item = { title: string; number: number; html_url: string; comments: number; labels: RawLabel[]; pull_request?: unknown };

	return fromEach(repositories, async (repository) =>
		(await getAll<Item>(`/repos/${repository}/issues?state=open`))
			.filter((item) => !item.pull_request)
			.map((item) => ({
				title: item.title,
				number: item.number,
				repository,
				url: item.html_url,
				comments: item.comments,
				labels: labelNames(item.labels),
			})),
	);
}

interface RawDetails {
	title: string;
	html_url: string;
	state: string;
	user: { login: string } | null;
	created_at: string;
	body: string | null;
}

export async function pullRequestDetails(repository: string, number: number): Promise<PullRequestDetails> {
	type Item = RawDetails & {
		draft?: boolean;
		merged: boolean;
		head: { sha: string; ref: string };
		base: { ref: string };
		additions: number;
		deletions: number;
		changed_files: number;
	};

	const item = await get<Item>(`/repos/${repository}/pulls/${number}`);

	return {
		title: item.title,
		number,
		repository,
		url: item.html_url,
		headSha: item.head.sha,
		state: item.merged ? 'merged' : item.state !== 'open' ? 'closed' : item.draft ? 'draft' : 'open',
		author: item.user?.login ?? 'ghost',
		createdAt: item.created_at,
		text: plainText(item.body, true),
		from: item.head.ref,
		into: item.base.ref,
		additions: item.additions,
		deletions: item.deletions,
		files: item.changed_files,
	};
}

export async function issueDetails(repository: string, number: number): Promise<IssueDetails> {
	const [item, comments] = await Promise.all([
		get<RawDetails & { comments: number; labels: RawLabel[] }>(`/repos/${repository}/issues/${number}`),
		getAll<RawComment>(`/repos/${repository}/issues/${number}/comments?`),
	]);

	return {
		title: item.title,
		number,
		repository,
		url: item.html_url,
		comments: item.comments,
		labels: labelNames(item.labels),
		state: item.state === 'open' ? 'open' : 'closed',
		author: item.user?.login ?? 'ghost',
		createdAt: item.created_at,
		text: plainText(item.body, true),
		thread: comments.map((comment) => ({
			id: comment.id,
			author: comment.user?.login ?? 'ghost',
			at: comment.created_at,
			url: comment.html_url,
			text: plainText(comment.body, true),
		})),
	};
}

/** The reviews people and bots left on GitHub. Three requests, so they are read only when asked for. */
export async function githubReviews(repository: string, number: number): Promise<PullReview[]> {
	const [reviews, comments, conversation] = await Promise.all([
		getAll<RawReview>(`/repos/${repository}/pulls/${number}/reviews?`),
		getAll<RawReviewComment>(`/repos/${repository}/pulls/${number}/comments?`),
		getAll<RawComment>(`/repos/${repository}/issues/${number}/comments?`),
	]);

	return pullReviews(reviews, comments, conversation);
}

/**
 * The changes of a pull request as one diff, with the commit they end at. The diff is read between two
 * commits, so a push in the meantime cannot make it another one.
 */
export async function pullRequestChanges(repository: string, number: number): Promise<{ diff: string; headSha: string }> {
	const { base, head } = await get<{ base: { sha: string }; head: { sha: string } }>(`/repos/${repository}/pulls/${number}`);
	const response = await fetch(`${API}/repos/${repository}/compare/${base.sha}...${head.sha}`, {
		headers: { Accept: 'application/vnd.github.diff' },
	});

	if (!response.ok) {
		throw new GithubError('Could not read the changes from GitHub.');
	}

	return { diff: await response.text(), headSha: head.sha };
}
