import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { PROJECT_NAME_MAX } from '../../feature/projects/account-projects.utils';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** The new project form, in the second column of Projects. */
@Component({
	imports: [ButtonDirective, TrPipe],
	host: { class: 'block min-h-0 flex-1 overflow-y-auto' },
	template: `
		<form class="grid max-w-xl gap-3 px-4 py-6" (submit)="create($event, name.value)">
			<h2 class="text-2xl font-semibold text-[var(--c-text-strong)]">{{ 'New project' | tr }}</h2>
			<input #name class="theme-focus min-h-11 rounded-[var(--radius)] border border-[var(--c-border)] bg-transparent px-3 text-[var(--c-text-strong)]" type="text" autocomplete="off" [maxLength]="limit" [attr.aria-label]="'Project name' | tr" [placeholder]="'Project name' | tr" />
			@if (error(); as message) {
				<p class="app-alert" role="alert">{{ message | tr }}</p>
			}
			<div>
				<button wbutton [loading]="saving()">{{ 'Create project' | tr }}</button>
			</div>
		</form>
	`,
})
export class ProjectNewComponent {
	private readonly _router = inject(Router);
	private readonly _route = inject(ActivatedRoute);
	private readonly _projects = inject(AccountProjectsService);
	protected readonly error = signal('');
	protected readonly limit = PROJECT_NAME_MAX;
	protected readonly saving = signal(false);

	protected async create(event: Event, name: string) {
		event.preventDefault();

		if (this.saving()) {
			return;
		}

		this.saving.set(true);
		this.error.set('');

		try {
			// With ?org= the project is the organization's.
			const id = await this._projects.create(name, this._route.snapshot.queryParamMap.get('org') ?? '');

			if (id) {
				await this._router.navigate(['/projects/project', id], { replaceUrl: true });
			}
		} catch (error) {
			console.error(error);
			this.error.set('Could not save the project. Try again.');
		} finally {
			this.saving.set(false);
		}
	}
}
