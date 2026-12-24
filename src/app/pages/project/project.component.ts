import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonDirective, InputComponent } from '@wawjs/ngx-ui';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { projectPin } from '../../feature/projects/account-projects.utils';
import { SessionPrefsService } from '../../feature/shell/session-prefs.service';
import { ShellService } from '../../feature/shell/shell.service';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** /create asks for a name; /profile/:id lists the project's sessions, pull requests and repositories. */
@Component({
	imports: [ButtonDirective, InputComponent, FormField, RouterLink, TrPipe],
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

				<section class="app-card mt-4 p-5">
					<div class="flex items-center gap-2">
						<h2 class="min-w-0 flex-1 text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Sessions' | tr }}</h2>
						<a class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" [routerLink]="['/profile', item.id, 'session']" [attr.aria-label]="'New session' | tr">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
						</a>
					</div>
					@for (session of sessions(); track session.id) {
						<a class="theme-interactive theme-focus flex min-h-11 items-center rounded-xl px-2 text-sm" [routerLink]="['/session', session.id]">
							<span class="min-w-0 flex-1 truncate">{{ session.title || ('Untitled session' | tr) }}</span>
						</a>
					} @empty {
						<p class="text-sm text-[var(--c-text)]">
							{{ (item.sessionIds.length ? 'Sessions show when their device is connected.' : 'No sessions yet.') | tr }}
						</p>
					}
				</section>

				<!-- Pull requests come from the repositories, so without one there is nothing to show. -->
				@if (repositories().length) {
					<section class="app-card mt-4 p-5">
						<h2 class="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Pull requests' | tr }}</h2>
						<p class="mt-3 text-sm text-[var(--c-text)]">{{ 'No pull requests yet.' | tr }}</p>
					</section>
				}

				<section class="app-card mt-4 p-5">
					<div class="flex items-center gap-2">
						<h2 class="min-w-0 flex-1 text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Repositories' | tr }}</h2>
						<a class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" [routerLink]="['/profile', item.id, 'repository']" [attr.aria-label]="'Add repository' | tr">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
						</a>
					</div>
					<p class="text-sm text-[var(--c-text)]">{{ 'No repositories yet.' | tr }}</p>
				</section>
			} @else if (!account.error()) {
				<p class="text-sm">{{ 'Loading…' | tr }}</p>
			}
		</div>
	`,
})
export class ProjectComponent {
	private readonly _router = inject(Router);
	private readonly _shell = inject(ShellService);

	protected readonly account = inject(AccountProjectsService);
	protected readonly prefs = inject(SessionPrefsService);
	protected readonly projectPin = projectPin;
	/** Empty at /create. */
	protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
	protected readonly project = computed(() => this.account.projects()?.find((item) => item.id === this.id));
	/** The project's sessions that the connected device knows. */
	protected readonly sessions = computed(() => {
		const ids = new Set(this.project()?.sessionIds);

		return this._shell.sessions().filter((item) => ids.has(item.id));
	});
	/** Nothing adds a repository yet: that page is the next step. */
	protected readonly repositories = signal<readonly string[]>([]);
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
