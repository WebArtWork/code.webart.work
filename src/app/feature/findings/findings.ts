import { effect, inject, signal, untracked, type Signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { injectProjectOwner } from '../projects/project-owner';
import { addFinding, deleteFinding, watchFindings } from './finding.api';
import type { WrongFinding } from './finding.model';

/** The findings of a project that were marked as wrong, by everybody in it. Call it where Angular can inject. */
export function injectFindings(projectId: Signal<string>) {
	const auth = inject(AuthService);
	const { key, owner } = injectProjectOwner(projectId);
	/** null until they have arrived. */
	const marks = signal<WrongFinding[] | null>(null);
	const error = signal('');

	effect((onCleanup) => {
		const id = projectId();

		key();

		let left = false;
		let stop: (() => void) | null = null;

		onCleanup(() => {
			left = true;
			stop?.();
		});

		untracked(() => {
			const current = owner();

			marks.set(null);
			error.set('');

			if (!current) {
				return;
			}

			const failed = (reason: unknown) => {
				console.error(reason);

				if (!left) {
					error.set('Could not load the wrong findings.');
				}
			};

			void watchFindings(current, id, (all) => !left && marks.set(all), failed).then((unsubscribe) => (left ? unsubscribe() : (stop = unsubscribe)), failed);
		});
	});

	/** False when it was not saved; `error` says so. */
	const save = async (action: (current: NonNullable<ReturnType<typeof owner>>, uid: string) => Promise<void>): Promise<boolean> => {
		const current = owner();
		const uid = auth.account()?.uid;

		error.set('');

		try {
			if (!current || !uid) {
				throw new Error('The project is not known.');
			}

			await action(current, uid);

			return true;
		} catch (reason) {
			console.error(reason);
			error.set('This was not saved. Try again.');

			return false;
		}
	};

	return {
		marks,
		error,
		add: (mark: Omit<WrongFinding, 'id' | 'byUid'>) => save((current, byUid) => addFinding(current, projectId(), { ...mark, byUid })),
		remove: (id: string) => save((current) => deleteFinding(current, projectId(), id)),
	};
}

export type Findings = ReturnType<typeof injectFindings>;
