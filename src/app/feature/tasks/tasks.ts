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
	const save = async (action: (current: NonNullable<ReturnType<typeof owner>>) => Promise<void>, current: ReturnType<typeof owner>, here: () => boolean): Promise<boolean> => {
		if (here()) {
			error.set('');
		}

		try {
			if (!current) {
				throw new Error('The project is not known.');
			}

			await action(current);

			return true;
		} catch (reason) {
			console.error(reason);

			if (here()) {
				error.set(SAVE_ERROR);
			}

			return false;
		}
	};

	type Change = Parameters<typeof updateTask>[4];

	/** Saves to the issue that is open now, also later when another one is open; its errors show only there. */
	const saver = () => {
		const [current, project, issueKey] = [owner(), projectId(), issue()];
		const here = () => projectId() === project && issue() === issueKey;

		return (action: (to: NonNullable<typeof current>, project: string, issueKey: string) => Promise<void>) => save((to) => action(to, project, issueKey), current, here);
	};
	const updateHere = () => {
		const saveHere = saver();

		return (id: string, change: Change) => saveHere((to, project, issueKey) => updateTask(to, project, issueKey, id, change));
	};

	return {
		tasks,
		error,
		add: (drafts: readonly TaskDraft[], newIssue: boolean) =>
			saver()((to, project, issueKey) => addTasks(to, project, issueKey, drafts, Math.max(0, ...(tasks() ?? []).map((task) => task.order)) + 1, newIssue)),
		updateHere,
		update: (id: string, change: Change) => updateHere()(id, change),
		remove: (id: string) => saver()((to, project, issueKey) => deleteTask(to, project, issueKey, id)),
	};
}
