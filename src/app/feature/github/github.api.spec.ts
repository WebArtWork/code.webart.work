import { afterEach, describe, expect, it, vi } from 'vitest';
import { openIssues } from './github.api';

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
