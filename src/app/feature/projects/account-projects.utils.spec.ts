import { describe, expect, it } from 'vitest';
import { cleanProjectName, projectPin, sidebarProjects, toAccountProject } from './account-projects.utils';

describe('account projects', () => {
	it('trims a name and cuts it to 80 characters', () => {
		expect(cleanProjectName('  Shop  ')).toBe('Shop');
		expect(cleanProjectName('   ')).toBe('');
		expect(cleanProjectName('a'.repeat(90))).toHaveLength(80);
	});

	it('reads only documents with a name', () => {
		expect(toAccountProject('1', { name: 'Shop', sessionIds: [] })).toEqual({ id: '1', name: 'Shop', sessionIds: [], repositories: [] });
		expect(toAccountProject('1', { name: 'Shop', repositories: ['o/r', 'https://github.com/o/r', '../x', 'o/r?a', 1] })?.repositories).toEqual(['o/r']);
		expect(toAccountProject('2', { name: '' })).toBeNull();
		expect(toAccountProject('3', null)).toBeNull();
	});

	it('keeps the sidebar to pinned projects, filled up to 5 with the latest', () => {
		const list = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => ({ id, name: id, sessionIds: [], repositories: [] }));
		const ids = (pins: string[]) => sidebarProjects(list, new Set(pins.map(projectPin))).map((item) => item.id);

		expect(ids([])).toEqual(['a', 'b', 'c', 'd', 'e']);
		expect(ids(['g'])).toEqual(['a', 'b', 'c', 'd', 'g']);
		expect(ids(['b', 'c', 'd', 'e', 'f', 'g'])).toEqual(['b', 'c', 'd', 'e', 'f', 'g']);
	});
});
