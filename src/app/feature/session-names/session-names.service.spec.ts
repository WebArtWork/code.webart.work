import { createEnvironmentInjector, EnvironmentInjector, Injector, runInInjectionContext } from '@angular/core';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { describe, expect, it, vi } from 'vitest';
import { AccountProjectsService } from '../projects/account-projects.service';
import { toAccountProject } from '../projects/account-projects.utils';
import { ShellService } from '../shell/shell.service';
import { SessionNamesService } from './session-names.service';

vi.mock('@wawjs/ai-ngx', () => ({ AiAgentStore: class {} }));
vi.mock('../projects/account-projects.service', () => ({ AccountProjectsService: class {} }));
vi.mock('../shell/shell.service', () => ({ ShellService: class {} }));

function setup(here: string[]) {
	const project = toAccountProject('p1', { name: 'Shop', sessionIds: ['s1', 's2'], sessionNames: { s1: ' Cart ', s2: 7 } })!;
	const nameSession = vi.fn(async () => undefined);
	const updateSession = vi.fn(async () => undefined);
	const injector = createEnvironmentInjector(
		[
			{ provide: AccountProjectsService, useValue: { projects: () => [project], nameSession } },
			{ provide: AiAgentStore, useValue: { client: () => ({ updateSession }) } },
			{ provide: ShellService, useValue: { has: (id: string) => here.includes(id), refresh: async () => undefined } },
		],
		Injector.NULL as EnvironmentInjector,
	);

	return { service: runInInjectionContext(injector, () => new SessionNamesService()), project, nameSession, updateSession };
}

describe('session names', () => {
	it('reads those the project keeps, and only texts', () => {
		const { service } = setup([]);

		expect([service.name('s1'), service.name('s2'), service.name('s3')]).toEqual(['Cart', '', '']);
	});

	it('names a session of another device in its project', async () => {
		const { service, project, nameSession, updateSession } = setup([]);

		await service.rename('s2', '  Payments ');
		expect(nameSession.mock.calls).toEqual([[project, 's2', 'Payments']]);
		expect(updateSession).not.toHaveBeenCalled();
		await service.rename('s2', ' ');
		expect(nameSession).toHaveBeenCalledTimes(1);
	});

	it('tells the connected agent too, and only it for a session of no project', async () => {
		const { service, nameSession, updateSession } = setup(['s1', 's9']);

		await service.rename('s1', 'A');
		await service.rename('s9', 'B');
		expect(nameSession).toHaveBeenCalledTimes(1);
		expect(updateSession.mock.calls).toEqual([['s1', { title: 'A' }], ['s9', { title: 'B' }]]);
		expect([service.canRename('s2'), service.canRename('s9'), service.canRename('s8')]).toEqual([true, true, false]);
	});

	it('works offline, where the project never answers, and tells a refusal', async () => {
		vi.useFakeTimers();
		const { service, nameSession, updateSession } = setup(['s1']);

		nameSession.mockReturnValueOnce(new Promise(() => undefined));
		const renaming = service.rename('s1', 'Offline');

		expect(updateSession).toHaveBeenCalledWith('s1', { title: 'Offline' });
		await vi.advanceTimersByTimeAsync(5000);
		await renaming;
		vi.useRealTimers();
		nameSession.mockRejectedValueOnce(new Error('refused'));
		await expect(service.rename('s2', 'No')).rejects.toThrow('refused');
	});
});
