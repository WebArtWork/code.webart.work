import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonDirective, InputComponent } from '@wawjs/ngx-ui';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** A project's page: empty at /create, filled with the project at /profile/:id. */
@Component({
	imports: [ButtonDirective, InputComponent, FormField, TrPipe],
	template: `
		<div class="app-page max-w-3xl">
			<h1 class="sr-only">{{ (id ? 'Project' : 'New project') | tr }}</h1>

			@if (account.error()) {
				<p class="app-alert mb-4" role="alert">{{ account.error() | tr }}</p>
			}

			@if (!id || project()) {
				<form class="app-card grid gap-3 p-6" novalidate (submit)="save($event)">
					<winput label="Project name" name="project-name" autocomplete="off" [required]="true" [formField]="projectForm.name" />
					@if (error()) {
						<p class="text-sm text-red-600" role="alert">{{ error() | tr }}</p>
					}
					<div>
						<button wbutton [loading]="saving()">{{ (id ? 'Save' : 'Create project') | tr }}</button>
					</div>
				</form>
			} @else if (!account.error()) {
				<p class="text-sm">{{ 'Loading…' | tr }}</p>
			}
		</div>
	`,
})
export class ProjectComponent {
	private readonly _router = inject(Router);

	protected readonly account = inject(AccountProjectsService);
	/** Empty at /create. */
	protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
	protected readonly project = computed(() => this.account.projects()?.find((item) => item.id === this.id));
	protected readonly saving = signal(false);
	protected readonly error = signal('');
	private readonly _model = signal({ name: '' });
	protected readonly projectForm = form(this._model, (path) => {
		required(path.name, { message: 'Enter a name.' });
	});
	private _filled = false;

	constructor() {
		effect(() => {
			const project = this.project();
			const list = this.account.projects();

			untracked(() => {
				if (project && !this._filled) {
					// Once: a later change of the list must not overwrite what is being typed.
					this._filled = true;
					this._model.set({ name: project.name });
				} else if (this.id && !project && list && !this.account.error()) {
					void this._router.navigate(['/projects'], { replaceUrl: true });
				}
			});
		});
	}

	protected async save(event: Event): Promise<void> {
		event.preventDefault();
		await submit(this.projectForm, async () => {
			this.saving.set(true);
			this.error.set('');
			try {
				if (this.id) {
					await this.account.rename(this.id, this._model().name);
				} else {
					const id = await this.account.create(this._model().name);

					if (id) {
						await this._router.navigate(['/profile', id], { replaceUrl: true });
					}
				}
			} catch (error) {
				console.error(error);
				this.error.set('Could not save the project. Try again.');
			} finally {
				this.saving.set(false);
			}
			return undefined;
		});
	}
}
