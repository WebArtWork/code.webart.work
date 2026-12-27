import { computed, effect, inject, signal, untracked, type Signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import type { ProjectOwner } from '../projects/account-projects.api';
import { AccountProjectsService } from '../projects/account-projects.service';
import { saveIssueState, watchIssueStates } from './issue-state.api';
import type { IssueState } from './issue-state.utils';

/** The states of the issues of one project, kept up to date. Call it where Angular can inject. */
export function injectIssueStates(projectId: Signal<string>) {
	const auth = inject(AuthService);
	const projects = inject(AccountProjectsService);

	/** `orgs:<id>` or `users:<uid>`; empty until the project is known. As text, so listening starts once. */
	const ownerKey = computed(() => {
		const project = projects.projects()?.find((item) => item.id === projectId());
		const uid = auth.account()?.uid;

		return !project || !uid ? '' : project.orgId ? `orgs:${project.orgId}` : `users:${uid}`;
	});
	const owner = (): ProjectOwner | null => {
		const [group, id] = ownerKey().split(':');

		return !id ? null : group === 'orgs' ? { orgId: id } : { uid: id };
	};
	/** null until the saved states have arrived. */
	const states = signal<Record<string, IssueState> | null>(null);
	const error = signal('');

	effect((onCleanup) => {
		const id = projectId();

		ownerKey();

		let left = false;
		let stop: (() => void) | null = null;

		onCleanup(() => {
			left = true;
			stop?.();
		});

		untracked(() => {
			const current = owner();

			states.set(null);
			error.set('');

			if (!current) {
				return;
			}

			const failed = (reason: unknown) => {
				console.error(reason);
				error.set('Could not load the progress of the issues.');
			};

			void watchIssueStates(current, id, (all) => !left && states.set(all), failed).then((unsubscribe) => (left ? unsubscribe() : (stop = unsubscribe)), failed);
		});
	});

	return {
		states,
		error,
		async save(key: string, state: IssueState): Promise<void> {
			const current = owner();

			if (!current) {
				return;
			}

			error.set('');

			try {
				await saveIssueState(current, projectId(), key, state);
			} catch (reason) {
				console.error(reason);
				error.set('Could not save the progress. Try again.');
			}
		},
	};
}
