import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonDirective, InputComponent } from '@wawjs/ngx-ui';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { projectPin } from '../../feature/projects/account-projects.utils';
import { SessionPrefsService } from '../../feature/shell/session-prefs.service';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** /create asks for a name; /profile/:id lists the project's pull requests, repositories and sessions. */
@Component({
	imports: [ButtonDirective, InputComponent, FormField, TrPipe],
	template: `
		<div class="app-page max-w-3xl">
			@if (account.error()) {
				<p class="app-alert mb-4" role="alert">{{ account.error() | tr }}</p>
			}

			@if (!id) {
				<h1 class="sr-only">{{ 'New project' | tr }}</h1>
				<form class="app-card grid gap-3 p-6" novalidate (submit)="create($event)">
					<winput label="Project name" name="project-name" autocomplete="off" [required]="true" [formField]="projectForm.name" />
					@if (error()) {
						<p class="text-sm text-red-600" role="alert">{{ error() | tr }}</p>
					}
					<div>
						<button wbutton [loading]="saving()">{{ 'Create project' | tr }}</button>
					</div>
				</form>
			} @else if (project(); as item) {
				<div class="flex items-center gap-2">
					<h1 class="min-w-0 flex-1 truncate text-2xl font-semibold text-[var(--c-text-strong)]">{{ item.name }}</h1>
					<button
						class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full"
						[class.text-[var(--c-accent)]]="prefs.pinned().has(projectPin(item.id))"
						[attr.aria-label]="(prefs.pinned().has(projectPin(item.id)) ? 'Unpin' : 'Pin') | tr"
						(click)="prefs.togglePinned(projectPin(item.id))"
						type="button"
					>
						<span class="material-symbols-outlined text-[20px]" aria-hidden="true">push_pin</span>
					</button>
				</div>

				@for (section of sections; track section.title) {
					<section class="app-card mt-4 p-5">
						<h2 class="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ section.title | tr }}</h2>
						<p class="mt-3 text-sm text-[var(--c-text)]">{{ section.empty | tr }}</p>
					</section>
				}
			} @else if (!account.error()) {
				<p class="text-sm">{{ 'Loading…' | tr }}</p>
			}
		</div>
	`,
})
export class ProjectComponent {
	private readonly _router = inject(Router);

	protected readonly account = inject(AccountProjectsService);
	protected readonly prefs = inject(SessionPrefsService);
	protected readonly projectPin = projectPin;
	/** Empty at /create. */
	protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
	protected readonly project = computed(() => this.account.projects()?.find((item) => item.id === this.id));
	/** Nothing fills these lists yet: a project has no repositories or sessions of its own. */
	protected readonly sections = [
		{ title: 'Pull requests', empty: 'No pull requests yet.' },
		{ title: 'Repositories', empty: 'No repositories yet.' },
		{ title: 'Sessions', empty: 'No sessions yet.' },
	];
	protected readonly saving = signal(false);
	protected readonly error = signal('');
	private readonly _model = signal({ name: '' });
	protected readonly projectForm = form(this._model, (path) => {
		required(path.name, { message: 'Enter a name.' });
	});

	constructor() {
		effect(() => {
			const gone = this.id && !this.project() && this.account.projects() && !this.account.error();

			if (gone) {
				untracked(() => void this._router.navigate(['/projects'], { replaceUrl: true }));
			}
		});
	}

	protected async create(event: Event): Promise<void> {
		event.preventDefault();
		await submit(this.projectForm, async () => {
			this.saving.set(true);
			this.error.set('');
			try {
				const id = await this.account.create(this._model().name);

				if (id) {
					await this._router.navigate(['/profile', id], { replaceUrl: true });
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
