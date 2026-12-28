import { computed, inject, Service, signal } from '@angular/core';
import { GithubMemoryService } from '../github/github-memory.service';
import { missingRepositories } from '../github/github.utils';
import { AccountProjectsService } from './account-projects.service';

/** Each project's GitHub repositories, saved in the project: the same for every member and on every device. */
@Service()
export class ProjectRepositoriesService {
	private readonly _projects = inject(AccountProjectsService);
	private readonly _memory = inject(GithubMemoryService);
	private readonly _copying = new Set<string>();
	private readonly _byProject = computed(
		() => new Map((this._projects.projects() ?? []).map(({ id, repositories }) => [id, [...repositories, ...missingRepositories(repositories, this._memory.repositories(id))]])),
	);
	/** Why the last change was not saved. */
	readonly error = signal('');

	/** Also those that only this device knows, until they are copied into the project. */
	list(projectId: string): string[] {
		return this._byProject().get(projectId) ?? [];
	}

	/** False when it was not saved. */
	async add(projectId: string, repository: string): Promise<boolean> {
		return !missingRepositories(this.list(projectId), [repository]).length || this._save(() => this._projects.addRepositories(projectId, [repository]));
	}

	async remove(projectId: string, repository: string): Promise<boolean> {
		// First here, or it would be copied into the project again.
		this._memory.removeRepository(projectId, repository);

		return !this._saved(projectId).includes(repository) || this._save(() => this._projects.removeRepository(projectId, repository));
	}

	/** Copies the repositories kept on this device by an earlier version into the project, once. */
	async copy(projectId: string): Promise<void> {
		const kept = this._memory.repositories(projectId);

		if (!kept.length || this._copying.has(projectId)) {
			return;
		}

		this._copying.add(projectId);
		try {
			const missing = missingRepositories(this._saved(projectId), kept);

			if (missing.length) {
				await this._projects.addRepositories(projectId, missing);
			}

			this._memory.forgetRepositories(projectId, kept);
		} catch (error) {
			// They stay on this device, and the next visit tries again.
			console.error(error);
		} finally {
			this._copying.delete(projectId);
		}
	}

	private _saved(projectId: string): string[] {
		return this._projects.projects()?.find((item) => item.id === projectId)?.repositories ?? [];
	}

	private async _save(action: () => Promise<void>): Promise<boolean> {
		this.error.set('');
		try {
			await action();

			return true;
		} catch (error) {
			console.error(error);
			this.error.set('Could not save the repositories. Try again.');

			return false;
		}
	}
}
