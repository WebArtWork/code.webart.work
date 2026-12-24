import { describe, expect, it } from 'vitest';
import { cleanProjectName, toAccountProject } from './account-projects.utils';

describe('account projects', () => {
	it('trims a name and cuts it to 80 characters', () => {
		expect(cleanProjectName('  Shop  ')).toBe('Shop');
		expect(cleanProjectName('   ')).toBe('');
		expect(cleanProjectName('a'.repeat(90))).toHaveLength(80);
	});

	it('reads only documents with a name', () => {
		expect(toAccountProject('1', { name: 'Shop', sessionIds: [] })).toEqual({ id: '1', name: 'Shop' });
		expect(toAccountProject('2', { name: '' })).toBeNull();
		expect(toAccountProject('3', null)).toBeNull();
	});
});
