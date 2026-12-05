import {
	cleanAgentName,
	normalizeAgentUrl,
	savedAgentId,
	sortSavedAgents,
	toSavedAgent,
} from './saved-agents.utils';

describe('saved agent addresses', () => {
	it('normalizes addresses and refuses ones too long for the rules', () => {
		expect(normalizeAgentUrl('  http://127.0.0.1:53011/ ')).toBe('http://127.0.0.1:53011');
		expect(normalizeAgentUrl('/agents/waw-code//')).toBe('/agents/waw-code');
		expect(normalizeAgentUrl(`https://a.dev/${'x'.repeat(300)}`)).toBe('');
	});

	it('gives one stable Firestore id per address', () => {
		const id = savedAgentId('http://127.0.0.1:53011');

		expect(id).toMatch(/^a[0-9a-z]+$/);
		expect(savedAgentId(' http://127.0.0.1:53011/')).toBe(id);
		expect(savedAgentId('http://127.0.0.1:53012')).not.toBe(id);
	});

	it('cuts names to 80 characters', () => {
		expect(cleanAgentName('  wawCode ')).toBe('wawCode');
		expect(cleanAgentName('n'.repeat(100))).toHaveLength(80);
	});

	it('reads documents and keeps nothing but address, name and time', () => {
		const when = new Date('2026-12-05T10:00:00Z');

		expect(
			toSavedAgent('a1', {
				url: 'http://x',
				name: 'X',
				token: 'secret',
				updatedAt: { toDate: () => when },
			}),
		).toEqual({ id: 'a1', url: 'http://x', name: 'X', updatedAt: when });
		expect(toSavedAgent('a2', { name: 'no url' })).toBeNull();
		expect(toSavedAgent('a3', null)).toBeNull();
	});

	it('lists the most recently used first, pending writes on top', () => {
		const agent = (id: string, time: string | null) => ({
			id,
			url: id,
			name: '',
			updatedAt: time ? new Date(time) : null,
		});
		const sorted = sortSavedAgents([
			agent('old', '2026-01-01'),
			agent('new', '2026-12-01'),
			agent('pending', null),
		]);

		expect(sorted.map((item) => item.id)).toEqual(['pending', 'new', 'old']);
	});
});
