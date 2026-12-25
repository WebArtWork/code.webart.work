import { describe, expect, it } from 'vitest';
import { DIFF_LIMIT, reviewPrompt, reviewSessions, reviewStatus, reviewVerdict, runReview, withoutSessions } from './review.model';

const agent = (events: unknown[], approvals: unknown[] = []) => ({
	async *sendMessage() {
		yield* events as never[];
	},
	async approve(_id: string, approval: unknown) {
		approvals.push(approval);
	},
});

describe('code review', () => {
	it('collects the answer and refuses every approval', async () => {
		const approvals: unknown[] = [];
		const events = [
			{ type: 'text', delta: 'One bug.\n' },
			{ type: 'approval_request', callId: 'c1' },
			{ type: 'text', delta: 'VERDICT: CHANGES' },
			{ type: 'done', stopReason: 'end' },
		];

		expect(await runReview(agent(events, approvals), 's', 'p')).toBe('One bug.\nVERDICT: CHANGES');
		expect(approvals).toEqual([{ callId: 'c1', approved: false }]);
	});

	it('fails on an error or an early stop', async () => {
		await expect(runReview(agent([{ type: 'error', message: 'No key' }]), 's', 'p')).rejects.toThrow('No key');
		await expect(runReview(agent([{ type: 'done', stopReason: 'max_steps' }]), 's', 'p')).rejects.toThrow('max_steps');
	});

	it('reads the verdict and marks a review of older commits', () => {
		expect(reviewVerdict('Fine.\nVERDICT: PASS')).toEqual({ status: 'passed', text: 'Fine.' });
		expect(reviewVerdict('Bug.\n**VERDICT: CHANGES**')).toEqual({ status: 'changes', text: 'Bug.' });
		expect(reviewVerdict('Looks odd.').status).toBe('done');

		const review = { status: 'passed' as const, text: '', sessionId: 's', headSha: 'a' };

		expect(reviewStatus(review, 'a')).toBe('passed');
		expect(reviewStatus(review, 'b')).toBe('outdated');
	});

	it('cuts a long diff and says so', () => {
		const prompt = reviewPrompt('t', 'x'.repeat(DIFF_LIMIT + 10));

		expect(prompt).toContain('only a part was reviewed');
		expect(prompt.length).toBeLessThan(DIFF_LIMIT + 1000);
	});
});

describe('review sessions', () => {
	it('leaves them out of the agent list', async () => {
		const client = { listSessions: async () => ({ sessions: [{ id: 'chat' }, { id: 'review' }] }) };
		const list = await withoutSessions(client as never, new Set(['review'])).listSessions();

		expect(list.sessions.map((item) => item.id)).toEqual(['chat']);
	});

	it('keeps the sessions of earlier runs', () => {
		const review = { status: 'reviewing' as const, text: '', sessionId: '', headSha: 'a', earlier: ['one'] };

		expect(reviewSessions(review)).toEqual(['one']);
		expect(reviewSessions({ ...review, sessionId: 'two' })).toEqual(['one', 'two']);
		expect(reviewSessions(undefined)).toEqual([]);
	});
});
