import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { form, FormField, required, submit } from '@angular/forms/signals';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ButtonDirective, InputComponent } from '@wawjs/ngx-ui';
import { filter, map } from 'rxjs';
import { GithubMemoryService } from '../../feature/github/github-memory.service';
import { openPullRequests, type PullRequest } from '../../feature/github/github.api';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { projectPin } from '../../feature/projects/account-projects.utils';
import { REVIEW_LABELS, reviewStatus } from '../../feature/review/review.model';
import { ReviewService } from '../../feature/review/review.service';
import { SessionPrefsService } from '../../feature/shell/session-prefs.service';
import { ShellService } from '../../feature/shell/shell.service';
import { resizableSize } from '../../shared/resizer/resizable-size';
import { ResizerComponent } from '../../shared/resizer/resizer.component';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { ProjectIssuesComponent } from './project-issues.component';
import { PullReviewsComponent } from './pull-reviews.component';

/**
 * /create asks for a name; /project/:id lists the project's sessions, pull requests with their reviews, issues and
 * repositories, with the open session in a second column. A narrow screen shows one of the two.
 */
@Component({
	imports: [ButtonDirective, InputComponent, FormField, ProjectIssuesComponent, PullReviewsComponent, ResizerComponent, RouterLink, RouterLinkActive, RouterOutlet, TrPipe],
	host: { class: 'flex min-h-0 flex-1' },
	template: `
		<div
			class="min-w-0 overflow-y-auto"
			[class]="id() ? 'w-full px-4 py-6 lg:w-[var(--lists-width)] lg:min-w-64' : 'app-page max-w-3xl'"
			[class.max-lg:hidden]="sessionOpen()"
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
						<a class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" [routerLink]="['/project', item.id, 'session']" [attr.aria-label]="'New session' | tr">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
						</a>
					</div>
					@for (session of sessions(); track session.id) {
						<a class="theme-interactive theme-focus flex min-h-11 items-center rounded-xl px-2 text-sm" [routerLink]="['/project', item.id, 'session', session.id]" routerLinkActive="bg-[var(--c-bg-tertiary)] font-medium" ariaCurrentWhenActive="page">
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
						<div class="flex items-center gap-2">
							<h2 class="min-w-0 flex-1 text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Pull requests' | tr }}</h2>
							<button class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" [disabled]="checking()" (click)="checkPulls()" [attr.aria-label]="'Refresh' | tr" type="button">
								<span class="material-symbols-outlined text-[20px]" [class.animate-spin]="checking()" aria-hidden="true">refresh</span>
							</button>
						</div>
						@for (pull of pulls() ?? []; track pull.url) {
							@let review = reviews.review(pull.url);
							@let status = review ? reviewStatus(review, pull.headSha) : null;
							<div class="border-b border-[var(--c-border)] py-1">
								<div class="flex flex-wrap items-center gap-2">
									<a class="theme-interactive theme-focus flex min-h-11 min-w-0 flex-1 basis-60 flex-col justify-center rounded-xl px-2 py-1 text-sm" [href]="pull.url" target="_blank" rel="noopener">
										<span class="line-clamp-2 break-words">{{ pull.title }}</span>
										<span class="truncate text-xs text-[var(--c-text-muted)]">{{ pull.repository }} #{{ pull.number }}</span>
									</a>
									@if (status) {
										<span class="app-badge" [class.app-badge--success]="status === 'passed'" role="status">{{ reviewLabels[status] | tr }}</span>
									}
									<button
										class="theme-interactive theme-focus inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm"
										[attr.aria-expanded]="opened().has(pull.url)"
										[attr.aria-label]="('Reviews' | tr) + ' ' + pull.repository + ' #' + pull.number"
										(click)="toggleReviews(pull.url)"
										type="button"
									>
										{{ 'Reviews' | tr }}
										<span class="material-symbols-outlined text-[20px]" aria-hidden="true">{{ opened().has(pull.url) ? 'expand_less' : 'expand_more' }}</span>
									</button>
									<button wbutton type="secondary" [outlined]="true" [isMultipleClicksAllowed]="true" [disabled]="status === 'reviewing'" (wClick)="codeReview(pull)">
										{{ (status && status !== 'reviewing' ? 'Review again' : 'Code review') | tr }}
									</button>
								</div>
								@if (noDevice() === pull.url) {
									<p class="px-2 py-2 text-sm">
										{{ 'Add a device to run a review.' | tr }}
										<a class="theme-focus underline" routerLink="/settings/devices" [queryParams]="{ next: '/project/' + item.id }">{{ 'Add a device' | tr }}</a>
									</p>
								}
								@if (review?.text) {
									<p class="mx-2 my-2 max-h-96 overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-[var(--c-bg-primary)] p-3 text-sm">{{ review!.status === 'failed' ? (review!.text | tr) : review!.text }}</p>
								}
								@if (opened().has(pull.url)) {
									<app-pull-reviews class="block" [pull]="pull" />
								}
							</div>
						} @empty {
							<p class="text-sm text-[var(--c-text)]">{{ (pulls() ? 'No open pull requests.' : checking() ? 'Loading…' : 'Press refresh to look for open pull requests.') | tr }}</p>
						}
						@if (unchecked().length) {
							<p class="mt-2 text-sm text-[var(--c-text-muted)]">{{ 'Could not check' | tr }}: {{ unchecked().join(', ') }}</p>
						}
					</section>

					<app-project-issues class="block" [repositories]="repositories()" />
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
			<app-resizer class="hidden lg:block" unit="%" [size]="split" [attr.aria-label]="'Resize the columns' | tr" />
			<div class="flex min-h-0 min-w-0 flex-1 flex-col lg:min-w-72" [class.max-lg:hidden]="!sessionOpen()">
				@if (sessionOpen()) {
					<a class="theme-interactive theme-focus flex min-h-11 shrink-0 items-center gap-2 border-b border-[var(--c-border)] px-4 text-sm lg:hidden" [routerLink]="['/project', id()]">
						<span class="material-symbols-outlined text-[20px]" aria-hidden="true">arrow_back</span>
						<span class="min-w-0 truncate">{{ project()?.name || ('Project' | tr) }}</span>
					</a>
				} @else {
					<div class="m-auto p-6 text-center">
						<span class="material-symbols-outlined text-[40px] text-[var(--c-text-muted)]" aria-hidden="true">forum</span>
						<p class="mt-2 text-sm">{{ 'Choose a session or start a new one.' | tr }}</p>
						<a class="mt-4" wbutton icon="add" [routerLink]="['/project', id(), 'session']">{{ 'New session' | tr }}</a>
					</div>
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
	/** A session, or the start of one, is in the second column. */
	protected readonly sessionOpen = toSignal(
		this._router.events.pipe(
			filter((event) => event instanceof NavigationEnd),
			map(() => !!this._route.snapshot.firstChild),
		),
		{ initialValue: !!this._route.snapshot.firstChild },
	);
	protected readonly project = computed(() => this.account.projects()?.find((item) => item.id === this.id()));
	/** The project's sessions that the connected device knows. */
	protected readonly sessions = computed(() => {
		const ids = new Set(this.project()?.sessionIds);

		return this._shell.sessions().filter((item) => ids.has(item.id));
	});
	protected readonly repositories = computed(() => this._memory.repositories(this.id()));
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
	/** The pull request whose review found no device. */
	protected readonly noDevice = signal('');
	/** The pull requests whose GitHub reviews are open. */
	protected readonly opened = signal<ReadonlySet<string>>(new Set());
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

		// Opening a project, or changing its repositories, looks for its open pull requests.
		effect(() => {
			this.id();
			const repositories = this._repositoryList();

			untracked(() => {
				this._check++;
				this.pulls.set(null);
				this.unchecked.set([]);
				this.checking.set(false);
				this.noDevice.set('');
				this.opened.set(new Set());

				if (repositories) {
					void this.checkPulls();
				}
			});
		});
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

	protected toggleReviews(url: string): void {
		this.opened.update((opened) => {
			const next = new Set(opened);

			return next.delete(url) ? next : next.add(url);
		});
	}

	protected async codeReview(pull: PullRequest): Promise<void> {
		this.noDevice.set('');

		if (!(await this.reviews.start(pull))) {
			this.noDevice.set(pull.url);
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
				const id = await this.account.create(this._model().name);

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
