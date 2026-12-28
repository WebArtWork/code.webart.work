import { effect, signal, untracked, type Signal } from '@angular/core';
import { injectProjectOwner } from '../projects/project-owner';
import { addTasks, deleteTask, updateTask, watchTasks } from './task.api';
import type { AgentTask, TaskDraft } from './task.model';

const SAVE_ERROR = 'The task was not saved. Try again.';

/** The tasks of one issue, kept up to date. Call it where Angular can inject. */
export function injectTasks(projectId: Signal<string>, issue: Signal<string>) {
	const { key, owner } = injectProjectOwner(projectId);
	/** null until they have arrived. */
	const tasks = signal<AgentTask[] | null>(null);
	const error = signal('');

	effect((onCleanup) => {
		const id = projectId();
		const issueKey = issue();

		key();

		let left = false;
		let stop: (() => void) | null = null;

		onCleanup(() => {
			left = true;
			stop?.();
		});

		untracked(() => {
			const current = owner();

			tasks.set(null);
			error.set('');

			if (!current) {
				return;
			}

			const failed = (reason: unknown) => {
				console.error(reason);

				if (!left) {
					error.set('Could not load the tasks.');
				}
			};

			void watchTasks(current, id, issueKey, (all) => !left && tasks.set(all), failed).then((unsubscribe) => (left ? unsubscribe() : (stop = unsubscribe)), failed);
		});
	});

	/** False when it was not saved; `error` says so. */
	const save = async (action: (current: NonNullable<ReturnType<typeof owner>>) => Promise<void>): Promise<boolean> => {
		const current = owner();

		error.set('');

		try {
			if (!current) {
				throw new Error('The project is not known.');
			}

			await action(current);

			return true;
		} catch (reason) {
			console.error(reason);
			error.set(SAVE_ERROR);

			return false;
		}
	};

	return {
		tasks,
		error,
		add: (drafts: readonly TaskDraft[], newIssue: boolean) =>
			save((current) => addTasks(current, projectId(), issue(), drafts, Math.max(0, ...(tasks() ?? []).map((task) => task.order)) + 1, newIssue)),
		update: (id: string, change: Parameters<typeof updateTask>[4]) => save((current) => updateTask(current, projectId(), issue(), id, change)),
		remove: (id: string) => save((current) => deleteTask(current, projectId(), issue(), id)),
	};
}
