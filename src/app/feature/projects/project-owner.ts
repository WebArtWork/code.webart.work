import { computed, inject, type Signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import type { ProjectOwner } from './account-projects.api';
import { AccountProjectsService } from './account-projects.service';

/** Whose project it is, where its documents are. Call it where Angular can inject. */
export function injectProjectOwner(projectId: Signal<string>) {
	const auth = inject(AuthService);
	const projects = inject(AccountProjectsService);

	/** `orgs:<id>` or `users:<uid>`; empty until the project is known. As text, so listening starts once. */
	const key = computed(() => {
		const project = projects.projects()?.find((item) => item.id === projectId());
		const uid = auth.account()?.uid;

		return !project || !uid ? '' : project.orgId ? `orgs:${project.orgId}` : `users:${uid}`;
	});

	return {
		key,
		owner(): ProjectOwner | null {
			const [group, id] = key().split(':');

			return !id ? null : group === 'orgs' ? { orgId: id } : { uid: id };
		},
	};
}
