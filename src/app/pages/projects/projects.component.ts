import { Component, computed, DestroyRef, effect, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AiAgentStore, AiProjectsComponent } from '@wawjs/ai-ngx';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { ChoiceService } from '../../feature/choice/choice.service';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { projectPin } from '../../feature/projects/account-projects.utils';
import { ReviewService } from '../../feature/review/review.service';
import { withoutSessions } from '../../feature/review/review.model';
import { SessionPrefsService } from '../../feature/shell/session-prefs.service';
import { ShellService } from '../../feature/shell/shell.service';
import { StartService } from '../../feature/start/start.service';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** The agent needs a moment to save a change before the list is read again. */
const REFRESH_DELAY_MS = 800;

/**
 * The account's projects, which need no agent: a list, or /create while there are none.
 * With an agent connected, its own projects and sessions (<ai-projects>) show below.
 */
@Component({
	imports: [AiProjectsComponent, ButtonDirective, RouterLink, TrPipe],
	template: `
		<div class="app-page max-w-3xl">
			<h1 class="sr-only">{{ 'Projects' | tr }}</h1>

			@if (account.error()) {
				<p class="app-alert mb-4" role="alert">{{ account.error() | tr }}</p>
			}

			@if (account.projects(); as list) {
				<ul class="grid gap-2" role="list">
					@for (project of list; track project.id) {
						<li class="app-card flex items-center gap-1 pr-2">
							<a class="theme-interactive theme-focus flex min-h-11 min-w-0 flex-1 items-center gap-3 px-4 py-3" [routerLink]="['/project', project.id]">
								<span class="material-symbols-outlined text-[20px]" aria-hidden="true">folder</span>
								<span class="min-w-0 flex-1 truncate font-medium text-[var(--c-text-strong)]">{{ project.name }}</span>
							</a>
							<button
								class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full"
								[class.text-[var(--c-accent)]]="prefs.pinned().has(projectPin(project.id))"
								[attr.aria-label]="(prefs.pinned().has(projectPin(project.id)) ? 'Unpin' : 'Pin') | tr"
								(click)="prefs.togglePinned(projectPin(project.id))"
								type="button"
							>
								<span class="material-symbols-outlined text-[20px]" aria-hidden="true">push_pin</span>
							</button>
						</li>
					}
				</ul>
				<a class="mt-4" wbutton type="secondary" icon="add" [outlined]="true" routerLink="/create">{{ 'New project' | tr }}</a>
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
	protected readonly prefs = inject(SessionPrefsService);
	protected readonly projectPin = projectPin;
	private readonly _reviewSessions = inject(ReviewService).sessionIds;
	/** The agent's client, with code review sessions left out of its list. */
	protected readonly client = computed(() => {
		const client = this._agent.client();

		return client && withoutSessions(client, this._reviewSessions());
	});
	/** The model chosen in settings; new sessions run on it. */
	protected readonly model = inject(ChoiceService).model;
	protected readonly agentName = computed(() => this._agent.info()?.agent.name ?? '');

	constructor() {
		// The desktop app connects to the wawCode of this computer by itself.
		void inject(StartService).connect();
		// With no projects yet, the empty project page is the place to start.
		effect(() => {
			if (this.account.projects()?.length === 0 && !this.account.error()) {
				void this._router.navigate(['/create'], { replaceUrl: true });
			}
		});
		inject(DestroyRef).onDestroy(() => clearTimeout(this._refresh));
	}

	/** <ai-projects> does not tell what changed, so after any action in it the sidebar reads the list again. */
	protected refreshSidebar(): void {
		clearTimeout(this._refresh);
		this._refresh = setTimeout(() => void this._shell.refresh(), REFRESH_DELAY_MS);
	}

	protected openSession(id: string): void {
		void this._router.navigate(this.account.sessionLink(id));
	}
}
