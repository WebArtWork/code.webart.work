import type { SessionSummary } from '@wawjs/ai-api-schema';
import type { Project } from './project.interface';
import { cleanProjectName, groupSessions } from './project.utils';

const session = (id: string, updatedAt: string): SessionSummary =>
	({
		schemaVersion: '0.1',
		id,
		title: id,
		model: 'm',
		createdAt: updatedAt,
		updatedAt,
		messageCount: 0,
	}) as SessionSummary;

const project = (id: string, name: string, sessionIds: string[]): Project => ({
	id,
	name,
	agentUrl: 'http://127.0.0.1:53011',
	sessionIds,
	createdAt: null,
	updatedAt: null,
});

describe('groupSessions', () => {
	const sessions = [
		session('a', '2026-11-01T10:00:00Z'),
		session('b', '2026-11-03T10:00:00Z'),
		session('c', '2026-11-02T10:00:00Z'),
	];

	it('puts sessions into their projects, newest first, and the rest into unsorted', () => {
		const { groups, unsorted } = groupSessions([project('p', 'Site', ['a', 'b'])], sessions);

		expect(groups[0]!.sessions.map((item) => item.id)).toEqual(['b', 'a']);
		expect(unsorted.map((item) => item.id)).toEqual(['c']);
	});

	it('skips ids the agent no longer has and shows a doubled session once', () => {
		const { groups, unsorted } = groupSessions(
			[project('p1', 'A', ['gone', 'a']), project('p2', 'B', ['a', 'c'])],
			sessions,
		);

		expect(groups.map((group) => group.sessions.map((item) => item.id))).toEqual([
			['a'],
			['c'],
		]);
		expect(unsorted.map((item) => item.id)).toEqual(['b']);
	});

	it('sorts projects by name', () => {
		const { groups } = groupSessions([project('1', 'Zeta', []), project('2', 'Alpha', [])], []);

		expect(groups.map((group) => group.project.name)).toEqual(['Alpha', 'Zeta']);
	});
});

describe('cleanProjectName', () => {
	it('trims and collapses spaces', () => {
		expect(cleanProjectName('  My   site ')).toBe('My site');
	});

	it('refuses empty and too long names', () => {
		expect(cleanProjectName('   ')).toBeNull();
		expect(cleanProjectName('x'.repeat(81))).toBeNull();
	});
});
