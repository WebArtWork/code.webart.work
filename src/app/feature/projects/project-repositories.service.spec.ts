import { createEnvironmentInjector, EnvironmentInjector, Injector, runInInjectionContext, signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { GithubMemoryService } from '../github/github-memory.service';
import { AccountProjectsService } from './account-projects.service';
import type { AccountProject } from './account-projects.utils';
import { ProjectRepositoriesService } from './project-repositories.service';

// Only their names are needed here: the real ones bring in the browser and Firebase.
vi.mock('../github/github-memory.service', () => ({ GithubMemoryService: class {} }));
vi.mock('./account-projects.service', () => ({ AccountProjectsService: class {} }));

/** One project with its saved repositories, and those an earlier version kept on this device. */
function setup(saved: string[], kept: string[]) {
	const projects = signal<AccountProject[]>([{ id: 'p1', name: 'Shop', sessionIds: [], repositories: saved }]);
	const local = signal(kept);
	const change = (next: (list: string[]) => string[]) => projects.update(([item]) => [{ ...item, repositories: next(item.repositories) }]);
	const account = {
		projects,
		addRepositories: vi.fn(async (_id: string, added: string[]) => change((list) => [...list, ...added])),
		removeRepositories: vi.fn(async (_id: string, gone: string[]) => change((list) => list.filter((item) => !gone.includes(item)))),
	};
	const forget = (_id: string, gone: readonly string[]) => local.update((list) => list.filter((item) => !gone.includes(item)));
	const memory = { repositories: () => local(), forgetRepositories: forget, removeRepository: (id: string, gone: string) => forget(id, [gone]) };
	const injector = createEnvironmentInjector(
		[{ provide: AccountProjectsService, useValue: account }, { provide: GithubMemoryService, useValue: memory }],
		Injector.NULL as EnvironmentInjector,
	);

	return { service: runInInjectionContext(injector, () => new ProjectRepositoriesService()), account, local };
}

describe('the repositories of a project', () => {
	it('copies those of this device once, without repeating one', async () => {
		const { service, account, local } = setup(['Owner/One'], ['owner/one', 'o/two']);

		expect(service.list('p1')).toEqual(['Owner/One', 'o/two']);
		await Promise.all([service.copy('p1'), service.copy('p1')]);
		await service.copy('p1');
		expect(account.addRepositories.mock.calls).toEqual([['p1', ['o/two']]]);
		expect(local()).toEqual([]);
		expect(service.list('p1')).toEqual(['Owner/One', 'o/two']);
	});

	it('keeps them on this device while they cannot be copied', async () => {
		const { service, account, local } = setup([], ['o/one']);
		const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

		account.addRepositories.mockRejectedValueOnce(new Error('offline'));
		await service.copy('p1');
		expect(local()).toEqual(['o/one']);
		expect(service.list('p1')).toEqual(['o/one']);
		log.mockRestore();
	});

	it('removes one from the project and from this device', async () => {
		const { service, local } = setup(['o/one'], ['o/one', 'o/two']);

		expect(await service.remove('p1', 'o/one')).toBe(true);
		expect(await service.remove('p1', 'o/two')).toBe(true);
		expect(service.list('p1')).toEqual([]);
		expect(local()).toEqual([]);
	});

	it('removes one while the copy that adds it is on its way', async () => {
		const { service, account } = setup([], ['o/one', 'o/two']);
		const add = account.addRepositories.getMockImplementation()!;

		account.addRepositories.mockImplementationOnce(async (id, added) => {
			await new Promise((done) => setTimeout(done, 5));
			await add(id, added);
		});
		const copying = service.copy('p1');

		expect(await service.remove('p1', 'o/one')).toBe(true);
		await copying;
		expect(service.list('p1')).toEqual(['o/two']);
	});

	it('shows one that two members wrote differently once, and removes both', async () => {
		const { service, account } = setup(['Owner/One', 'owner/one', 'o/two'], []);

		expect(service.list('p1')).toEqual(['Owner/One', 'o/two']);
		await service.remove('p1', 'Owner/One');
		expect(account.projects()[0].repositories).toEqual(['o/two']);
	});

	it('saves an added one that only this device knew', async () => {
		const { service, account } = setup([], ['o/one']);

		expect(await service.add('p1', 'o/one')).toBe(true);
		expect(account.addRepositories).toHaveBeenCalledWith('p1', ['o/one']);
	});

	it('says when a change was not saved, and adds none twice', async () => {
		const { service, account } = setup(['o/one'], []);
		const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

		expect(await service.add('p1', 'O/One')).toBe(true);
		expect(account.addRepositories).not.toHaveBeenCalled();
		account.addRepositories.mockRejectedValueOnce(new Error('refused'));
		expect(await service.add('p1', 'o/two')).toBe(false);
		expect(service.error('p2')).toBe('');
		expect(service.error('p1')).not.toBe('');
		log.mockRestore();
	});
});
