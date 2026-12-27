import { Component, computed, DestroyRef, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AiAgentStore, AiProjectsComponent } from '@wawjs/ai-ngx';
import { filter, map } from 'rxjs';
import { ChoiceService } from '../../feature/choice/choice.service';
import { OrganizationsService } from '../../feature/organizations/organizations.service';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { projectPin } from '../../feature/projects/account-projects.utils';
import { ReviewService } from '../../feature/review/review.service';
import { withoutSessions } from '../../feature/review/review.model';
import { SessionPrefsService } from '../../feature/shell/session-prefs.service';
import { ShellService } from '../../feature/shell/shell.service';
import { StartService } from '../../feature/start/start.service';
import { resizableSize } from '../../shared/resizer/resizable-size';
import { ResizerComponent } from '../../shared/resizer/resizer.component';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** The agent needs a moment to save a change before the list is read again. */
const REFRESH_DELAY_MS = 800;

/**
 * The account's projects and organizations, which need no agent. A second column shows an organization, a project, or the form for a new organization or project.
 * With an agent connected, its own projects and sessions (<ai-projects>) show below.
 */
@Component({
	imports: [AiProjectsComponent, ResizerComponent, RouterLink, RouterLinkActive, RouterOutlet, TrPipe],
	host: { class: 'flex min-h-0 flex-1' },
	template: `
		<div
			class="min-w-0 overflow-y-auto"
			[class]="columnOpen() ? 'w-full px-4 py-6 lg:w-[var(--lists-width)] lg:min-w-64' : 'app-page max-w-3xl'"
			[class.max-lg:hidden]="columnOpen()"
			[style.--lists-width]="split.value() + '%'"
		>
			<h1 class="sr-only">{{ 'Projects' | tr }}</h1>

			@if (account.error()) {
				<p class="app-alert mb-4" role="alert">{{ account.error() | tr }}</p>
			}

			@if (account.projects(); as list) {
				<div class="mb-2 flex items-center gap-2">
					<h2 class="min-w-0 flex-1 text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Organizations' | tr }}</h2>
					<a class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" routerLink="/projects/new-org" [attr.aria-label]="'New organization' | tr">
						<span class="material-symbols-outlined text-[22px]" aria-hidden="true">add</span>
					</a>
				</div>
				<ul class="grid gap-2" role="list">
					@for (item of organizations(); track item.id) {
						<li class="app-card overflow-hidden">
							<a class="theme-interactive theme-focus flex min-h-11 items-center gap-3 px-4 py-3" [routerLink]="['/projects/org', item.id]" routerLinkActive="bg-[var(--c-bg-tertiary)]" ariaCurrentWhenActive="page">
								<span class="material-symbols-outlined text-[20px]" aria-hidden="true">group</span>
								<span class="min-w-0 flex-1 truncate font-medium text-[var(--c-text-strong)]">{{ item.name }}</span>
								<span class="material-symbols-outlined text-[20px]" aria-hidden="true">chevron_right</span>
							</a>
						</li>
					} @empty {
						<li class="text-sm">{{ (organizations() ? 'No organizations yet.' : 'Loading…') | tr }}</li>
					}
				</ul>
				@if (organizationError(); as message) {
					<p class="app-alert mt-3" role="alert">{{ message | tr }}</p>
				}

				<div class="mt-8 mb-2 flex items-center gap-2">
					<h2 class="min-w-0 flex-1 text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Projects' | tr }}</h2>
					<a class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" routerLink="/projects/new" [attr.aria-label]="'New project' | tr">
						<span class="material-symbols-outlined text-[22px]" aria-hidden="true">add</span>
					</a>
				</div>
				<ul class="grid gap-2" role="list">
					@for (project of list; track project.id) {
						@if (!project.orgId) {
						<li class="app-card flex items-center gap-1 overflow-hidden pr-2">
							<a class="theme-interactive theme-focus flex min-h-11 min-w-0 flex-1 items-center gap-3 px-4 py-3" [routerLink]="['/projects/project', project.id]" routerLinkActive="bg-[var(--c-bg-tertiary)]" ariaCurrentWhenActive="page">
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
					}
					@if (!hasOwn()) {
						<li class="text-sm">{{ 'No projects yet.' | tr }}</li>
					}
				</ul>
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

		@if (columnOpen()) {
			<app-resizer class="hidden lg:block" unit="%" [size]="split" [attr.aria-label]="'Resize the columns' | tr" />
		}
		<div [class]="columnOpen() ? 'flex min-h-0 min-w-0 flex-1 flex-col lg:min-w-72' : 'hidden'">
			@if (columnOpen()) {
				<a class="theme-interactive theme-focus flex min-h-11 shrink-0 items-center gap-2 border-b border-[var(--c-border)] px-4 text-sm lg:hidden" routerLink="/projects">
					<span class="material-symbols-outlined text-[20px]" aria-hidden="true">arrow_back</span>
					<span>{{ 'Projects' | tr }}</span>
				</a>
			}
			<router-outlet />
		</div>
	`,
})
export class ProjectsComponent {
	private readonly _router = inject(Router);
	private readonly _agent = inject(AiAgentStore);
	private readonly _shell = inject(ShellService);
	private _refresh?: ReturnType<typeof setTimeout>;

	private readonly _route = inject(ActivatedRoute);
	private readonly _organizations = inject(OrganizationsService);

	protected readonly account = inject(AccountProjectsService);
	protected readonly organizations = this._organizations.organizations;
	protected readonly organizationError = this._organizations.error;
	/** Whether any project is the account's own, not an organization's. */
	protected readonly hasOwn = computed(() => !!this.account.projects()?.some((item) => !item.orgId));
	/** The first column's share of the page, in percent. */
	protected readonly split = resizableSize('projects', { initial: 50, min: 20, max: 80 });
	/** An organization is in the second column. */
	protected readonly columnOpen = toSignal(
		this._router.events.pipe(
			filter((event) => event instanceof NavigationEnd),
			map(() => !!this._route.snapshot.firstChild),
		),
		{ initialValue: !!this._route.snapshot.firstChild },
	);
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
