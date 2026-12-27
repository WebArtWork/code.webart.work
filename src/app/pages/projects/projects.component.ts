import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AiAgentStore, AiProjectsComponent } from '@wawjs/ai-ngx';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { filter, map } from 'rxjs';
import { ChoiceService } from '../../feature/choice/choice.service';
import { OrganizationsService } from '../../feature/organizations/organizations.service';
import { NAME_LIMIT } from '../../feature/organizations/organizations.utils';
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
 * The account's projects and organizations, which need no agent. An organization opens in a second column.
 * With an agent connected, its own projects and sessions (<ai-projects>) show below.
 */
@Component({
	imports: [AiProjectsComponent, ButtonDirective, ResizerComponent, RouterLink, RouterLinkActive, RouterOutlet, TrPipe],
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
				<ul class="grid gap-2" role="list">
					@for (project of list; track project.id) {
						@if (!project.orgId) {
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
					}
				</ul>
				@if (organizations()?.length) {
					<h2 class="mb-2 mt-8 text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Organizations' | tr }}</h2>
					<ul class="grid gap-2" role="list">
						@for (item of organizations(); track item.id) {
							<li class="app-card">
								<a class="theme-interactive theme-focus flex min-h-11 items-center gap-3 px-4 py-3" [routerLink]="['/projects/org', item.id]" routerLinkActive="bg-[var(--c-bg-tertiary)]" ariaCurrentWhenActive="page">
									<span class="material-symbols-outlined text-[20px]" aria-hidden="true">group</span>
									<span class="min-w-0 flex-1 truncate font-medium text-[var(--c-text-strong)]">{{ item.name }}</span>
									<span class="material-symbols-outlined text-[20px]" aria-hidden="true">chevron_right</span>
								</a>
							</li>
						}
					</ul>
				}

				<div class="mt-4 flex flex-wrap gap-2">
					<a wbutton type="secondary" icon="add" [outlined]="true" routerLink="/create">{{ 'New project' | tr }}</a>
					<button wbutton type="secondary" icon="group_add" [outlined]="true" [isMultipleClicksAllowed]="true" (wClick)="addingOrganization.set(true)">{{ 'New organization' | tr }}</button>
				</div>
				@if (addingOrganization()) {
					<form class="mt-3 flex flex-wrap gap-2" (submit)="createOrganization($event, name.value)">
						<input #name class="theme-focus min-h-11 min-w-0 flex-[1_1_14rem] rounded-[var(--radius)] border border-[var(--c-border)] bg-transparent px-3 text-[var(--c-text-strong)]" type="text" [maxLength]="nameLimit" [attr.aria-label]="'Organization name' | tr" [placeholder]="'Organization name' | tr" />
						<button wbutton>{{ 'Create organization' | tr }}</button>
						<button wbutton type="secondary" [text]="true" [disableSubmit]="true" (wClick)="addingOrganization.set(false)">{{ 'Cancel' | tr }}</button>
					</form>
				}
				@if (organizationError(); as message) {
					<p class="app-alert mt-3" role="alert">{{ message | tr }}</p>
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
	protected readonly nameLimit = NAME_LIMIT;
	protected readonly organizations = this._organizations.organizations;
	protected readonly organizationError = this._organizations.error;
	protected readonly addingOrganization = signal(false);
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

	protected async createOrganization(event: Event, name: string): Promise<void> {
		event.preventDefault();

		if (await this._organizations.create(name)) {
			this.addingOrganization.set(false);
		}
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
