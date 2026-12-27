import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { form, FormField, required, submit } from '@angular/forms/signals';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ButtonDirective, InputComponent } from '@wawjs/ngx-ui';
import { filter, map } from 'rxjs';
import { AgentSelectComponent } from '../../feature/choice/agent-select.component';
import { GithubMemoryService } from '../../feature/github/github-memory.service';
import { openPullRequests, type PullRequest } from '../../feature/github/github.api';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { projectPin, type AccountProject } from '../../feature/projects/account-projects.utils';
import { REVIEW_LABELS, reviewStatus } from '../../feature/review/review.model';
import type { RelaySessionInfo } from '../../feature/relay/relay.model';
import { RelayRemoteService } from '../../feature/relay/relay.remote.service';
import { ReviewService } from '../../feature/review/review.service';
import { SessionPrefsService } from '../../feature/shell/session-prefs.service';
import { ShellService } from '../../feature/shell/shell.service';
import { resizableSize } from '../../shared/resizer/resizable-size';
import { ResizerComponent } from '../../shared/resizer/resizer.component';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { ProjectIssuesComponent } from './project-issues.component';

/**
 * /create asks for a name; /project/:id lists the project's sessions, pull requests, issues and repositories.
 * A second column comes with an open session, pull request or issue; a narrow screen shows one of the two.
 */
@Component({
	imports: [AgentSelectComponent, ButtonDirective, InputComponent, FormField, ProjectIssuesComponent, ResizerComponent, RouterLink, RouterLinkActive, RouterOutlet, TrPipe],
	host: { class: 'flex min-h-0 flex-1' },
	template: `
		<div
			class="min-w-0 overflow-y-auto"
			[class]="!id() ? 'app-page max-w-3xl' : columnOpen() ? 'w-full px-4 py-6 lg:w-[var(--lists-width)] lg:min-w-64' : 'w-full px-4 py-6'"
			[class.max-lg:hidden]="columnOpen()"
			[style.--lists-width]="split.value() + '%'"
		>
			@if (account.error()) {
				<p class="app-alert mb-4" role="alert">{{ account.error() | tr }}</p>
			}

			@if (!id()) {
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
				@if (error()) {
					<p class="app-alert mb-4" role="alert">{{ error() | tr }}</p>
				}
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
					@if (account.canDelete(item)) {
						@if (deleting() === item.id) {
							<button wbutton type="danger" [outlined]="true" (wClick)="remove(item)">{{ 'Delete for good' | tr }}</button>
							<button wbutton type="secondary" [text]="true" (wClick)="deleting.set('')">{{ 'Cancel' | tr }}</button>
						} @else {
							<button class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" [attr.aria-label]="'Delete' | tr" (click)="deleting.set(item.id)" type="button">
								<span class="material-symbols-outlined text-[20px]" aria-hidden="true">delete</span>
							</button>
						}
					}
				</div>

				<section class="app-card mt-4 p-5">
					<div class="flex items-center gap-2">
						<h2 class="min-w-0 flex-1 text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Sessions' | tr }}</h2>
						<app-agent-select [key]="item.id" [remote]="true" [label]="'Agent for new sessions' | tr" />
						<a class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" [routerLink]="['/project', item.id, 'session']" [attr.aria-label]="'New session' | tr">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
						</a>
					</div>
					@for (session of sessions(); track session.id) {
						<a class="theme-interactive theme-focus flex min-h-11 items-center rounded-xl px-2 text-sm" [routerLink]="session.deviceId ? ['/project', item.id, 'remote', session.deviceId, session.id] : ['/project', item.id, 'session', session.id]" routerLinkActive="bg-[var(--c-bg-tertiary)] font-medium" ariaCurrentWhenActive="page">
							<span class="min-w-0 flex-1 truncate">{{ session.title || ('Untitled session' | tr) }}</span>
							@if (session.agent) {
								<span class="shrink-0 text-xs text-[var(--c-text-muted)]">{{ session.agent }}</span>
							}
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
						<div class="flex items-center gap-2">
							<h2 class="min-w-0 flex-1 text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Pull requests' | tr }}</h2>
							<button class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" [disabled]="checking()" (click)="checkPulls()" [attr.aria-label]="'Refresh' | tr" type="button">
								<span class="material-symbols-outlined text-[20px]" [class.animate-spin]="checking()" aria-hidden="true">refresh</span>
							</button>
						</div>
						@for (pull of pulls() ?? []; track pull.url) {
							@let review = reviews.review(pull.url);
							@let status = review ? reviewStatus(review, pull.headSha) : null;
							<a
								class="theme-interactive theme-focus flex min-h-11 items-center gap-2 rounded-xl px-2 py-1 text-sm"
								[routerLink]="['/project', item.id, 'pull', ...pull.repository.split('/'), pull.number]"
								routerLinkActive="bg-[var(--c-bg-tertiary)] font-medium"
								ariaCurrentWhenActive="page"
							>
								<span class="flex min-w-0 flex-1 flex-col">
									<span class="line-clamp-2 break-words">{{ pull.title }}</span>
									<span class="truncate text-xs text-[var(--c-text-muted)]">{{ pull.repository }} #{{ pull.number }}</span>
								</span>
								@if (status) {
									<span class="app-badge" [class.app-badge--success]="status === 'passed'" role="status">{{ reviewLabels[status] | tr }}</span>
								}
							</a>
						} @empty {
							<!-- When no repository answered, only the line below is true. -->
							@if (!pulls() || unchecked().length < repositories().length) {
								<p class="text-sm text-[var(--c-text)]">{{ (pulls() ? 'No open pull requests.' : checking() ? 'Loading…' : 'Press refresh to look for open pull requests.') | tr }}</p>
							}
						}
						@if (unchecked().length) {
							<p class="mt-2 text-sm text-[var(--c-text-muted)]">{{ 'Could not check' | tr }}: {{ unchecked().join(', ') }}</p>
						}
					</section>

					<app-project-issues class="block" [projectId]="item.id" [repositories]="repositories()" />
				}

				<section class="app-card mt-4 p-5">
					<div class="flex items-center gap-2">
						<h2 class="min-w-0 flex-1 text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Repositories' | tr }}</h2>
						<a class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" [routerLink]="['/project', item.id, 'repository']" [attr.aria-label]="'Add repository' | tr">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
						</a>
					</div>
					@for (repository of repositories(); track repository) {
						<div class="flex min-h-11 items-center gap-2">
							<a class="theme-focus min-w-0 flex-1 truncate rounded-md px-2 text-sm" [href]="'https://github.com/' + repository" target="_blank" rel="noopener">{{ repository }}</a>
							<button class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" (click)="removeRepository(repository)" [attr.aria-label]="('Remove' | tr) + ' ' + repository" type="button">
								<span class="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
							</button>
						</div>
					} @empty {
						<p class="text-sm text-[var(--c-text)]">{{ 'No repositories yet.' | tr }}</p>
					}
				</section>
			} @else if (!account.error()) {
				<p class="text-sm">{{ 'Loading…' | tr }}</p>
			}
		</div>

		@if (id()) {
			@if (columnOpen()) {
				<app-resizer class="hidden lg:block" unit="%" [size]="split" [attr.aria-label]="'Resize the columns' | tr" />
			}
			<div [class]="columnOpen() ? 'flex min-h-0 min-w-0 flex-1 flex-col lg:min-w-72' : 'hidden'">
				@if (columnOpen()) {
					<a class="theme-interactive theme-focus flex min-h-11 shrink-0 items-center gap-2 border-b border-[var(--c-border)] px-4 text-sm lg:hidden" [routerLink]="['/project', id()]">
						<span class="material-symbols-outlined text-[20px]" aria-hidden="true">arrow_back</span>
						<span class="min-w-0 truncate">{{ project()?.name || ('Project' | tr) }}</span>
					</a>
				}
				<router-outlet />
			</div>
		}
	`,
})
export class ProjectComponent {
	private readonly _router = inject(Router);
	private readonly _shell = inject(ShellService);
	private readonly _memory = inject(GithubMemoryService);

	protected readonly account = inject(AccountProjectsService);
	protected readonly prefs = inject(SessionPrefsService);
	protected readonly projectPin = projectPin;
	private readonly _route = inject(ActivatedRoute);
	/** Empty at /create. A signal, as the router keeps this page when another project is opened. */
	protected readonly id = toSignal(this._route.paramMap.pipe(map((params) => params.get('id') ?? '')), {
		initialValue: this._route.snapshot.paramMap.get('id') ?? '',
	});
	/** The first column's share of the page, in percent. */
	protected readonly split = resizableSize('project', { initial: 50, min: 20, max: 80 });
	/** A session, a pull request or an issue is in the second column. */
	protected readonly columnOpen = toSignal(
		this._router.events.pipe(
			filter((event) => event instanceof NavigationEnd),
			map(() => !!this._route.snapshot.firstChild),
		),
		{ initialValue: !!this._route.snapshot.firstChild },
	);
	protected readonly project = computed(() => this.account.projects()?.find((item) => item.id === this.id()));
	private readonly _remote = inject(RelayRemoteService);
	/** The agents of the other devices; text, so a heartbeat does not start the listeners again. */
	private readonly _remoteIds = computed(() => (this.id() ? this._remote.machines().flatMap((machine) => machine.agents.map((agent) => agent.id)).sort().join(' ') : ''));
	private readonly _remoteSessions = signal<Record<string, RelaySessionInfo[]>>({});
	/** The project's sessions on the connected agent, on the other agents of this computer and on other devices. */
	protected readonly sessions = computed(() => {
		const ids = new Set(this.project()?.sessionIds);

		const connected = this._shell.sessions();
		const known = new Set(connected.map((item) => item.id));

		return [
			...connected.map((item) => ({ ...item, agent: '', deviceId: '' })),
			...this._shell.others().filter(({ session }) => !known.has(session.id)).map(({ session, agent }) => ({ ...session, agent: agent.label, deviceId: '' })),
			...this._remote.machines().flatMap((machine) =>
				machine.agents.flatMap((agent) =>
					(this._remoteSessions()[agent.id] ?? [])
						.filter((item) => !known.has(item.id))
						.map((item) => ({ id: item.id, title: item.title, updatedAt: new Date(item.updatedAt).toISOString(), agent: `${machine.name}: ${agent.agentName}`, deviceId: agent.id })),
				),
			),
		]
			.filter((item, index, all) => ids.has(item.id) && all.findIndex((other) => other.id === item.id) === index)
			.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	});
	protected readonly repositories = computed(() => this._memory.repositories(this.id()));
	/** As text, so that other changes of the project do not load the sessions again. */
	private readonly _sessionIds = computed(() => (this.project()?.sessionIds ?? []).join(' '));
	private readonly _repositoryList = computed(() => this.repositories().join(' '));
	/** Only the answer to the latest check is shown. */
	private _check = 0;
	/** null until GitHub has answered. */
	protected readonly pulls = signal<PullRequest[] | null>(null);
	protected readonly unchecked = signal<string[]>([]);
	protected readonly checking = signal(false);
	protected readonly reviews = inject(ReviewService);
	protected readonly reviewStatus = reviewStatus;
	protected readonly reviewLabels = REVIEW_LABELS;
	protected readonly saving = signal(false);
	protected readonly error = signal('');
	private readonly _model = signal({ name: '' });
	protected readonly projectForm = form(this._model, (path) => {
		required(path.name, { message: 'Enter a name.' });
	});

	constructor() {
		effect(() => {
			const gone = this.id() && !this.project() && this.account.projects() && !this.account.error();

			if (gone) {
				untracked(() => void this._router.navigate(['/projects'], { replaceUrl: true }));
			}
		});

		effect((onCleanup) => {
			const ids = this._remoteIds().split(' ').filter(Boolean);
			const wanted = this._sessionIds().split(' ').filter(Boolean);
			let left = false;
			const stops: (() => void)[] = [];

			onCleanup(() => {
				left = true;
				stops.forEach((stop) => stop());
			});

			untracked(() => {
				for (const id of ids) {
					this._remote
						.store()
						.watchSessions(id, (list) => this._remoteSessions.update((all) => ({ ...all, [id]: list })), console.error, wanted)
						.then((stop) => (left ? stop() : stops.push(stop)), console.error);
				}
			});
		});

		// Opening a project, or changing its repositories, looks for its open pull requests.
		effect(() => {
			this.id();
			const repositories = this._repositoryList();

			untracked(() => {
				this._check++;
				this.pulls.set(null);
				this.unchecked.set([]);
				this.checking.set(false);

				if (repositories) {
					void this.checkPulls();
				}
			});
		});
	}

	/** The project whose delete waits for a second press. */
	protected readonly deleting = signal('');

	/** The page then finds its project gone and goes back to the list. */
	protected async remove(item: AccountProject): Promise<void> {
		this.deleting.set('');
		this.error.set('');

		try {
			await this.account.remove(item);
		} catch (error) {
			console.error(error);
			this.error.set('Could not delete the project. Try again.');
		}
	}

	protected async checkPulls(): Promise<void> {
		const check = ++this._check;

		this.checking.set(true);
		const { items, failed } = await openPullRequests(this.repositories());

		if (check === this._check) {
			this.pulls.set(items);
			this.unchecked.set(failed);
			this.checking.set(false);
		}
	}

	protected removeRepository(repository: string): void {
		this._memory.removeRepository(this.id(), repository);
	}

	protected async create(event: Event): Promise<void> {
		event.preventDefault();
		await submit(this.projectForm, async () => {
			this.saving.set(true);
			this.error.set('');
			try {
				const id = await this.account.create(this._model().name, this._route.snapshot.queryParamMap.get('org') ?? '');

				if (id) {
					await this._router.navigate(['/project', id], { replaceUrl: true });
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
