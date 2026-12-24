import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { AiAgentStore, AiProjectsComponent } from '@wawjs/ai-ngx';
import { ButtonDirective, InputComponent } from '@wawjs/ngx-ui';
import { ChoiceService } from '../../feature/choice/choice.service';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { ShellService } from '../../feature/shell/shell.service';
import { StartService } from '../../feature/start/start.service';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** The agent needs a moment to save a change before the list is read again. */
const REFRESH_DELAY_MS = 800;

/**
 * The account's projects, which need no agent: a short onboarding while there are none, then a list.
 * With an agent connected, its own projects and sessions (<ai-projects>) show below.
 */
@Component({
	imports: [AiProjectsComponent, ButtonDirective, InputComponent, FormField, TrPipe],
	template: `
		<div class="app-page max-w-3xl">
			<h1 class="sr-only">{{ 'Projects' | tr }}</h1>

			@if (account.error()) {
				<p class="app-alert mb-4" role="alert">{{ account.error() | tr }}</p>
			}

			@if (account.projects(); as list) {
				@if (list.length) {
					<ul class="grid gap-2" role="list">
						@for (project of list; track project.id) {
							<li class="app-card flex min-h-11 items-center gap-3 px-4 py-3">
								<span class="material-symbols-outlined text-[20px]" aria-hidden="true">folder</span>
								<span class="min-w-0 flex-1 truncate font-medium text-[var(--c-text-strong)]">{{ project.name }}</span>
							</li>
						}
					</ul>
				} @else if (!account.error()) {
					<div class="text-center">
						<span class="material-symbols-outlined text-[40px] text-[var(--c-text-muted)]" aria-hidden="true">create_new_folder</span>
						<h2 class="mt-2 text-xl font-semibold text-[var(--c-text-strong)]">{{ 'Create your first project' | tr }}</h2>
						<p class="mt-2 text-sm text-[var(--c-text)]">{{ 'A project keeps one piece of work together. No agent is needed to create it.' | tr }}</p>
					</div>
				}

				@if (!list.length || adding()) {
					<form class="mx-auto mt-4 grid max-w-md gap-3" novalidate (submit)="create($event)">
						<winput label="Project name" name="project-name" autocomplete="off" [required]="true" [formField]="projectForm.name" />
						@if (createError()) {
							<p class="text-sm text-red-600" role="alert">{{ createError() | tr }}</p>
						}
						<button wbutton [loading]="creating()">{{ 'Create project' | tr }}</button>
					</form>
				} @else {
					<button class="mt-4" wbutton type="secondary" icon="add" [outlined]="true" [isMultipleClicksAllowed]="true" (wClick)="adding.set(true)">
						{{ 'New project' | tr }}
					</button>
				}
			} @else {
				<p class="text-sm">{{ 'Loading…' | tr }}</p>
			}

			@if (client(); as agentClient) {
				<h2 class="mb-3 mt-10 text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'On the connected agent' | tr }}</h2>
				<ai-projects
					[client]="agentClient"
					[agentName]="agentName()"
					[model]="model()"
					sessionPath="/session/"
					(open)="openSession($event)"
					(click)="refreshSidebar()"
					(change)="refreshSidebar()"
					(submit)="refreshSidebar()"
				/>
			}
		</div>
	`,
})
export class ProjectsComponent {
	private readonly _router = inject(Router);
	private readonly _agent = inject(AiAgentStore);
	private readonly _shell = inject(ShellService);
	private _refresh?: ReturnType<typeof setTimeout>;

	protected readonly account = inject(AccountProjectsService);
	protected readonly adding = signal(false);
	protected readonly creating = signal(false);
	protected readonly createError = signal('');
	private readonly _project = signal({ name: '' });
	protected readonly projectForm = form(this._project, (path) => {
		required(path.name, { message: 'Enter a name.' });
	});

	protected readonly client = this._agent.client;
	/** The model chosen in settings; new sessions run on it. */
	protected readonly model = inject(ChoiceService).model;
	protected readonly agentName = computed(() => this._agent.info()?.agent.name ?? '');

	constructor() {
		// The desktop app connects to the wawCode of this computer by itself.
		void inject(StartService).connect();
		inject(DestroyRef).onDestroy(() => clearTimeout(this._refresh));
	}

	protected async create(event: Event): Promise<void> {
		event.preventDefault();
		await submit(this.projectForm, async () => {
			this.creating.set(true);
			this.createError.set('');
			try {
				if (await this.account.create(this._project().name)) {
					this._project.set({ name: '' });
					this.adding.set(false);
				}
			} catch (error) {
				console.error(error);
				this.createError.set('Could not create the project. Try again.');
			} finally {
				this.creating.set(false);
			}
			return undefined;
		});
	}

	/** <ai-projects> does not tell what changed, so after any action in it the sidebar reads the list again. */
	protected refreshSidebar(): void {
		clearTimeout(this._refresh);
		this._refresh = setTimeout(() => void this._shell.refresh(), REFRESH_DELAY_MS);
	}

	protected openSession(id: string): void {
		void this._router.navigate(['/session', id]);
	}
}
