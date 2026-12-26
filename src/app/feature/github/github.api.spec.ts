import { afterEach, describe, expect, it, vi } from 'vitest';
import { githubErrorText, issueDetails, openIssues, pullRequestDetails } from './github.api';

describe('open issues', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('leaves pull requests out and names the repositories that cannot be read', async () => {
		const issue = { title: 'Bug', number: 1, html_url: 'u1', comments: 2, labels: [{ name: 'bug' }, 'old'] };

		vi.stubGlobal('fetch', async (url: string) =>
			url.includes('/repos/a/private/') ? new Response('', { status: 404 }) : Response.json([issue, { ...issue, number: 2, pull_request: {} }]),
		);

		expect(await openIssues(['a/b', 'a/private'])).toEqual({
			items: [{ title: 'Bug', number: 1, repository: 'a/b', url: 'u1', comments: 2, labels: ['bug', 'old'] }],
			failed: ['a/private'],
		});
	});
});

describe('details', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('names the state of a pull request', async () => {
		const pull = { title: 'T', html_url: 'u', user: null, created_at: '', body: '**Why**', head: { sha: 's', ref: 'f' }, base: { ref: 'master' }, additions: 1, deletions: 2, changed_files: 3 };
		const states = [
			{ state: 'open', merged: false },
			{ state: 'open', merged: false, draft: true },
			{ state: 'closed', merged: true },
			{ state: 'closed', merged: false },
		];
		const found = [];

		for (const state of states) {
			vi.stubGlobal('fetch', async () => Response.json({ ...pull, ...state }));
			found.push(await pullRequestDetails('a/b', 1));
		}

		expect(found.map((item) => item.state)).toEqual(['open', 'draft', 'merged', 'closed']);
		expect(found[0]).toMatchObject({ text: 'Why', author: 'ghost', headSha: 's' });
	});

	it('reads an issue with its comments, or says why not', async () => {
		vi.stubGlobal('fetch', async (url: string) =>
			Response.json(
				url.includes('/comments')
					? [{ id: 7, user: { login: 'dev' }, body: 'Yes', created_at: 'd', html_url: 'c' }]
					: { title: 'Bug', html_url: 'u', state: 'open', user: { login: 'dev' }, created_at: 'd', body: null, comments: 1, labels: ['bug'] },
			),
		);
		expect(await issueDetails('a/b', 1)).toMatchObject({ title: 'Bug', state: 'open', labels: ['bug'], thread: [{ id: 7, author: 'dev', text: 'Yes' }] });

		vi.stubGlobal('fetch', async () => new Response('', { status: 403 }));
		expect(githubErrorText(await issueDetails('a/b', 1).catch((error) => error))).toBe('GitHub limit reached. Try again later.');
	});
});
