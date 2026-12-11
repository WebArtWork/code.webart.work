import type { SessionSummary } from '@wawjs/ai-client';
import { chatToOpen } from './start.model';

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

	it('creates a new session when the newest one has messages', () => {
		expect(chatToOpen([session('a', '2026-01-01T00:00:00Z', 0), session('b', '2026-01-02T00:00:00Z', 3)])).toEqual({ create: true });
	});
});
