import { createEnvironmentInjector, EnvironmentInjector, Injector, runInInjectionContext, signal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../auth/auth.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { SettingsService } from '../settings/settings.service';
import { changeGithubAccounts } from './github-accounts.api';
import { GithubAccountsService } from './github-accounts.service';
import { GithubMemoryService } from './github-memory.service';

// Only their names are needed here: the real ones bring in the browser and Firebase.
vi.mock('../auth/auth.service', () => ({ AuthService: class {} }));
vi.mock('../organizations/organizations.service', () => ({ OrganizationsService: class {} }));
vi.mock('../settings/settings.service', () => ({ SettingsService: class {} }));
vi.mock('./github-memory.service', () => ({ GithubMemoryService: class {} }));
vi.mock('./github-accounts.api', () => ({ changeGithubAccounts: vi.fn() }));

const change = vi.mocked(changeGithubAccounts);

function setup(profile: string[] | null, organization: string[], kept: string[]) {
	const own = signal(profile);
	const shared = signal(organization);
	const local = signal(kept);

	change.mockImplementation(async (owner, next) => {
		const list = 'orgId' in owner ? shared : (own as typeof shared);

		list.update((all) => ('add' in next ? [...all, ...next.add] : all.filter((item) => !next.remove.includes(item))));
	});

	const memory = { accounts: local, forgetAccounts: (gone: readonly string[]) => local.update((list) => list.filter((item) => !gone.some((name) => name.toLowerCase() === item.toLowerCase()))) };
	const injector = createEnvironmentInjector(
		[
			{ provide: AuthService, useValue: { account: () => ({ uid: 'ann' }) } },
			{ provide: OrganizationsService, useValue: { organizations: () => [{ id: 'o1', githubAccounts: shared() }] } },
			{ provide: SettingsService, useValue: { githubAccounts: own } },
			{ provide: GithubMemoryService, useValue: memory },
		],
		Injector.NULL as EnvironmentInjector,
	);

	return { service: runInInjectionContext(injector, () => new GithubAccountsService()), local, own };
}

describe('GitHub organizations', () => {
	beforeEach(() => {
		change.mockReset();
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
	});

	it('are of the profile for a personal project, and of the organization for its projects', async () => {
		const { service } = setup(['Mine'], ['Shared'], []);

		expect([service.list(''), service.list('o1')]).toEqual([['Mine'], ['Shared']]);
		await service.add('', 'mine');
		await service.add('', 'Two');
		await service.add('o1', 'Two');
		await service.remove('o1', 'SHARED');
		expect(change.mock.calls).toEqual([
			[{ uid: 'ann' }, { add: ['Two'] }],
			[{ orgId: 'o1' }, { add: ['Two'] }],
			[{ orgId: 'o1' }, { remove: ['SHARED', 'Shared'] }],
		]);
		expect([service.list(''), service.list('o1')]).toEqual([['Mine', 'Two'], ['Two']]);
	});

	it('of this device move into the profile once, never into an organization', async () => {
		const { service, local } = setup(['One'], [], ['one', 'Two']);

		expect(service.list('o1')).toEqual([]);
		await Promise.all([service.copy(), service.copy()]);
		expect(change.mock.calls).toEqual([[{ uid: 'ann' }, { add: ['Two'] }]]);
		expect([service.list(''), local()]).toEqual([['One', 'Two'], []]);
	});

	it('stay on this device until the profile is read and saved', async () => {
		const { service, local, own } = setup(null, [], ['Two']);

		await service.copy();
		expect(change).not.toHaveBeenCalled();
		own.set([]);
		change.mockRejectedValueOnce(new Error('refused'));
		await service.copy();
		expect([service.list(''), local()]).toEqual([['Two'], ['Two']]);
	});

	it('removed while they are copied stay removed', async () => {
		const { service } = setup([], [], ['Two']);
		const copying = service.copy();

		await service.remove('', 'Two');
		await copying;
		expect(service.list('')).toEqual([]);
	});

	it('tell when a change was not saved', async () => {
		const { service } = setup([], [], []);

		change.mockRejectedValueOnce(new Error('refused'));
		expect(await service.add('o1', 'Two')).toBe(false);
		expect(service.error()).not.toBe('');
	});
});
