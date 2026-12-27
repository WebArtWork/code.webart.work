import { describe, expect, it } from 'vitest';
import { plainText, pullReviews, type RawComment, type RawReview, type RawReviewComment } from './github.reviews';

const codex = { login: 'chatgpt-codex-connector[bot]' };
const person = { login: 'dev' };
const review = (id: number, more: Partial<RawReview> = {}): RawReview => ({ id, user: codex, state: 'COMMENTED', body: '', submitted_at: `2026-12-0${id}`, html_url: '', ...more });
const comment = (id: number, more: Partial<RawReviewComment> = {}): RawReviewComment => ({
	id,
	pull_request_review_id: 1,
	user: codex,
	path: 'src/a.ts',
	line: 5,
	subject_type: 'line',
	body: 'Bug',
	created_at: '',
	html_url: '',
	...more,
});

describe('plainText', () => {
	it('reads a Codex finding', () => {
		expect(plainText('**<sub><sub>![P2 Badge](https://img.shields.io/badge/P2)</sub></sub>  Keep the id**\n\nReturn `Promise<string>` here.')).toBe(
			'P2  Keep the id\n\nReturn `Promise<string>` here.',
		);
	});

	it('leaves out hidden notes and folded blocks, also nested ones', () => {
		expect(plainText('<!-- x -->\r\nFine.\n<details>a <details>b</details> c</details>\n')).toBe('Fine.');
		expect(plainText('<details><summary>Log</summary>\nline</details>', true)).toBe('Log\nline');
		expect(plainText(null)).toBe('');
	});
});

describe('pullReviews', () => {
	it('puts findings and replies under their review, the newest review first', () => {
		const list = pullReviews(
			[review(1), review(2, { user: person, state: 'APPROVED' }), review(3, { user: person })],
			[comment(10), comment(11, { line: null }), comment(12, { line: null, subject_type: 'file' }), comment(13, { in_reply_to_id: 10, pull_request_review_id: 3, user: person, body: 'Fixed' })],
			[],
		);

		// Review 3 only carries the reply, so it is not one of its own.
		expect(list.map((item) => [item.id, item.state])).toEqual([
			[2, 'approved'],
			[1, 'commented'],
		]);
		expect(list[1].findings.map((item) => item.outdated)).toEqual([false, true, false]);
		expect(list[1].findings[0].replies).toEqual([{ id: 13, author: 'dev', text: 'Fixed' }]);
	});

	it('takes only the review answers of Codex from the conversation', () => {
		const said = (id: number, user: RawComment['user'], body: string): RawComment => ({ id, user, body, created_at: '2026-12-05', html_url: '' });
		const list = pullReviews([], [], [said(1, person, '@codex review'), said(2, codex, '<!-- codex-review-receipt:v1 -->\nNo major issues.'), said(3, codex, 'Summary')]);

		expect(list.map((item) => item.text)).toEqual(['No major issues.']);
	});
});
