import type { Project, Session, SessionSummary } from '@wawjs/ai-client';
import { activityOf, applySessionPrefs, groupSessions, PINNED_KEY, summarizeInput, whenLabel } from './shell.model';

const session = (id: string, updatedAt: string, rest: Partial<SessionSummary> = {}): SessionSummary => ({
	id,
	agent: 'a',
	model: 'm',
	createdAt: updatedAt,
	updatedAt,
	messageCount: 1,
	...rest,
});
const project = (id: string, name: string): Project => ({
	schemaVersion: '0.2',
	id,
	name,
	createdAt: '2026-01-01T00:00:00Z',
	updatedAt: '2026-01-01T00:00:00Z',
	sessionCount: 1,
}) as Project;

describe('groupSessions', () => {
	it('lists loose sessions first, then projects, newest session first', () => {
		const groups = groupSessions(
			[
				session('a', '2026-01-01T10:00:00Z', { title: 'old', projectId: 'p1' }),
				session('b', '2026-01-03T10:00:00Z', { title: 'new', projectId: 'p1' }),
				session('c', '2026-01-02T10:00:00Z', { title: 'loose' }),
			],
			[project('p1', 'Site')],
		);

		expect(groups.map((group) => group.key)).toEqual(['', 'p1']);
		expect(groups[1].sessions.map((item) => item.id)).toEqual(['b', 'a']);
	});

	it('treats a session of an unknown project as loose and skips empty projects', () => {
		const groups = groupSessions([session('a', '2026-01-01T10:00:00Z', { projectId: 'gone' })], [project('p1', 'Empty')]);

		expect(groups).toHaveLength(1);
		expect(groups[0].key).toBe('');
	});

	it('keeps titles that contain the search, ignoring case', () => {
		const groups = groupSessions(
			[session('a', '2026-01-01T10:00:00Z', { title: 'Fix Login' }), session('b', '2026-01-02T10:00:00Z', { title: 'Deploy' })],
			[],
			'login',
		);

		expect(groups[0].sessions.map((item) => item.id)).toEqual(['a']);
	});
});

describe('activityOf', () => {
	const call = (callId: string, tool: string, input: Record<string, unknown>) => ({ type: 'tool_call' as const, callId, tool, input });
	const result = (callId: string, tool: string, isError: boolean) => ({ type: 'tool_result' as const, callId, tool, output: '', isError });
	const message = (role: 'assistant' | 'tool', content: Session['messages'][number]['content']) => ({ id: 'm', role, content, createdAt: '' });

	it('lists calls newest first with their state', () => {
		const items = activityOf({
			messages: [
				message('assistant', [call('1', 'files.read', { path: 'a.ts' }), call('2', 'shell.run', { command: 'npm test' })]),
				message('tool', [result('1', 'files.read', false), result('2', 'shell.run', true)]),
				message('assistant', [call('3', 'files.list', {})]),
			],
		});

		expect(items.map((item) => [item.callId, item.state])).toEqual([
			['3', 'waiting'],
			['2', 'error'],
			['1', 'done'],
		]);
		expect(items[1].summary).toBe('npm test');
	});

	it('is empty without a session', () => {
		expect(activityOf(null)).toEqual([]);
	});
});

describe('summarizeInput', () => {
	it('prefers a path or command and cuts long values', () => {
		expect(summarizeInput({ path: 'src/a.ts', content: 'x' })).toBe('src/a.ts');
		expect(summarizeInput({ command: 'x'.repeat(200) }, 20)).toHaveLength(20);
		expect(summarizeInput({})).toBe('');
	});
});

describe('whenLabel', () => {
	it('shows the time today and the date otherwise', () => {
		const now = new Date('2026-12-08T12:00:00');

		expect(whenLabel('2026-12-08T09:05:00', now, 'en')).toMatch(/09:05|9:05/);
		expect(whenLabel('2026-12-01T09:05:00', now, 'en')).toMatch(/Dec/);
		expect(whenLabel('nonsense', now, 'en')).toBe('');
	});
});

describe('applySessionPrefs', () => {
	const make = (id: string): SessionSummary => ({ id, updatedAt: '2026-01-01T00:00:00Z', messageCount: 0 }) as SessionSummary;
	const groups = [{ key: '', name: '', sessions: [make('a'), make('b'), make('c')] }];

	it('puts pinned sessions first and hides archived ones', () => {
		const result = applySessionPrefs(groups, new Set(['c']), new Set(['b']));

		expect(result.map((group) => group.sessions.map((s) => s.id))).toEqual([['c'], ['a']]);
		expect(result[0].key).toBe(PINNED_KEY);
	});

	it('shows archived sessions on request and drops empty groups', () => {
		expect(applySessionPrefs(groups, new Set(), new Set(['b']), true)[0].sessions).toHaveLength(3);
		expect(applySessionPrefs(groups, new Set(), new Set(['a', 'b', 'c']))).toEqual([]);
	});
});
