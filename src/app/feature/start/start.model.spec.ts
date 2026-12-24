import type { SessionSummary } from '@wawjs/ai-client';
import { chatToOpen, retry } from './start.model';

const session = (id: string, updatedAt: string, messageCount: number): SessionSummary => ({
	id,
	agent: 'a',
	model: 'm',
	createdAt: updatedAt,
	updatedAt,
	messageCount,
});

describe('chatToOpen', () => {
	it('creates a session when there is none', () => {
		expect(chatToOpen([])).toEqual({ create: true });
	});

	it('reuses the newest session while it is empty', () => {
		expect(chatToOpen([session('a', '2026-01-01T00:00:00Z', 4), session('b', '2026-01-02T00:00:00Z', 0)])).toEqual({ open: 'b' });
	});

	it('leaves an empty session alone that has a name, a project or another model', () => {
		const empty = session('a', '2026-01-01T00:00:00Z', 0);

		expect(chatToOpen([{ ...empty, title: 'Shop' }])).toEqual({ create: true });
		expect(chatToOpen([{ ...empty, projectId: 'p' }])).toEqual({ create: true });
		expect(chatToOpen([empty], 'other')).toEqual({ create: true });
		expect(chatToOpen([empty], 'm')).toEqual({ open: 'a' });
	});

	it('creates a new session when the newest one has messages', () => {
		expect(chatToOpen([session('a', '2026-01-01T00:00:00Z', 0), session('b', '2026-01-02T00:00:00Z', 3)])).toEqual({ create: true });
	});
});

describe('retry', () => {
	const noSleep = () => Promise.resolve();

	it('returns the first value it gets', async () => {
		let calls = 0;

		expect(await retry(async () => (++calls === 3 ? 'ok' : null), 5, 1, noSleep)).toBe('ok');
		expect(calls).toBe(3);
	});

	it('gives up with null after the last try, and treats a throw as a miss', async () => {
		let calls = 0;

		expect(
			await retry(
				async () => {
					calls++;
					throw new Error('busy');
				},
				4,
				1,
				noSleep,
			),
		).toBeNull();
		expect(calls).toBe(4);
	});
});
