import { describe, expect, it } from 'vitest';
import { cleanEmail, cleanName, toOrganization, toOrganizationDevice } from './organizations.utils';

describe('organizations', () => {
	it('cleans names and emails', () => {
		expect(cleanName('  Web   Art  ')).toBe('Web Art');
		expect(cleanEmail(' Ann@Example.COM ')).toBe('ann@example.com');
		expect(cleanEmail('ann')).toBe('');
		expect(cleanEmail('a b@example.com')).toBe('');
	});

	it('reads a document and drops a broken one', () => {
		const data = { name: 'WAW', ownerUid: 'u', ownerEmail: 'a@b.co', members: ['a@b.co', 1] };

		expect(toOrganization('1', data)).toEqual({ id: '1', ...data, members: ['a@b.co'], githubAccounts: [] });
		expect(toOrganization('1', { name: 'WAW' })).toBeNull();
	});

	it('shares nothing of a device that is only listed', () => {
		const data = { name: 'PC', agents: ['Claude: Main'], ownerUid: 'u', ownerEmail: 'a@b.co' };

		expect(toOrganizationDevice('u_1', data)).toMatchObject({ shareModels: false, lastSeen: 0 });
		expect(toOrganizationDevice('u_1', { ...data, shareModels: true, updatedAt: { toMillis: () => 5 } })).toMatchObject({ shareModels: true, lastSeen: 5 });
	});
});
