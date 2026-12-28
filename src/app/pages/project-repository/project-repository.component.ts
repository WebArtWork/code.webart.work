import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { GithubAccountsService } from '../../feature/github/github-accounts.service';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { ProjectRepositoriesService } from '../../feature/projects/project-repositories.service';
import { findAccount, GithubError, searchRepositories, type Repository } from '../../feature/github/github.api';
import { parseAccount, parseRepository } from '../../feature/github/github.utils';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** GitHub allows few searches a minute, so typing settles before one is sent. */
const SEARCH_DELAY_MS = 500;

/** Adds repositories to a project: from the organizations added by name, or by link. */
@Component({
	imports: [ButtonDirective, TrPipe],
	template: `
		<div class="app-page grid items-start gap-4 xl:grid-cols-[24rem_minmax(0,1fr)]">
			<h1 class="sr-only">{{ 'Add repository' | tr }}</h1>

			<section class="app-card flex min-w-0 flex-col gap-4 p-5">
				@if (ofOrganization()) {
					<p class="text-sm">{{ 'All members of the organization see these GitHub organizations and the repositories of this project.' | tr }}</p>
				}
				@if (saved.error(id); as text) {
					<p class="text-sm text-red-600" role="alert">{{ text | tr }}</p>
				}
				<div>
					<h2 class="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Organizations' | tr }}</h2>
					<ul class="mt-2" role="list">
						@for (account of accounts(); track account) {
							<li class="flex min-h-11 items-center gap-2">
								<span class="min-w-0 flex-1 truncate font-medium text-[var(--c-text-strong)]">{{ account }}</span>
								<button class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" (click)="removeAccount(account)" [attr.aria-label]="('Remove' | tr) + ' ' + account" type="button">
									<span class="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
								</button>
							</li>
						}
					</ul>
					@if (mine().length) {
						<p class="mt-2 text-sm">{{ 'From your profile. Add one to share it with the members:' | tr }}</p>
						<div class="mt-2 flex flex-wrap gap-2">
							@for (account of mine(); track account) {
								<button wbutton type="secondary" [outlined]="true" [isMultipleClicksAllowed]="true" [attr.aria-label]="('Add' | tr) + ' ' + account" (wClick)="share(account)">{{ account }}</button>
							}
						</div>
					}
					<form class="mt-2 flex gap-2" (submit)="addAccount($event, accountInput)">
						<input #accountInput class="field theme-focus" [attr.aria-label]="'Organization or profile' | tr" [placeholder]="'Organization or profile' | tr" autocomplete="off" />
						<button wbutton [loading]="adding()" [isMultipleClicksAllowed]="true">{{ 'Add' | tr }}</button>
					</form>
					@if (accountError() || github.error(); as text) {
						<p class="mt-2 text-sm text-red-600" role="alert">{{ text | tr }}</p>
					}
				</div>

				<div class="border-t border-[var(--c-border)] pt-4">
					<h2 class="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Private repository' | tr }}</h2>
					<form class="mt-2 flex gap-2" (submit)="addLink($event, linkInput)">
						<input #linkInput class="field theme-focus" [attr.aria-label]="'Repository link' | tr" [placeholder]="'Repository link' | tr" autocomplete="off" />
						<button wbutton [isMultipleClicksAllowed]="true">{{ 'Add' | tr }}</button>
					</form>
					@if (linkMessage()) {
						<p class="mt-2 text-sm" role="status">{{ linkMessage() | tr }}</p>
					}
				</div>
			</section>

			@if (accounts().length) {
				<section class="app-card min-w-0 p-5">
					<h2 class="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Repositories' | tr }}</h2>

					<input class="field theme-focus mt-3 w-full" type="search" [value]="text()" (input)="text.set($any($event.target).value)" [attr.aria-label]="'Search repositories' | tr" [placeholder]="'Search repositories' | tr" />

					@if (searchError()) {
						<p class="mt-3 text-sm text-red-600" role="alert">{{ searchError() | tr }}</p>
					}

					<ul class="mt-2" role="list">
						@for (item of found(); track item.fullName) {
							<li class="flex min-h-11 items-center gap-3 border-b border-[var(--c-border)] py-2">
								<span class="min-w-0 flex-1">
									<span class="block break-words font-medium text-[var(--c-text-strong)]">{{ item.fullName }}</span>
									<span class="block truncate text-sm text-[var(--c-text-muted)]">{{ item.description }}</span>
								</span>
								@if (added().has(item.fullName.toLowerCase())) {
									<span class="text-sm text-[var(--c-text-muted)]">{{ 'Added' | tr }}</span>
								} @else {
									<button wbutton type="secondary" [outlined]="true" [isMultipleClicksAllowed]="true" [attr.aria-label]="('Add' | tr) + ' ' + item.fullName" (wClick)="add(item.fullName)">{{ 'Add' | tr }}</button>
								}
							</li>
						} @empty {
							@if (!searching() && !searchError()) {
								<li class="py-3 text-sm">{{ 'No repositories found.' | tr }}</li>
							}
						}
					</ul>

					@if (searching()) {
						<p class="mt-3 text-sm">{{ 'Loading…' | tr }}</p>
					}
				</section>
			}
		</div>
	`,
	styles: `
		.field {
			min-width: 0;
			flex: 1;
			min-height: 2.75rem;
			padding: 0 0.75rem;
			border: 1px solid var(--c-border);
			border-radius: var(--radius);
			background: var(--c-bg-primary);
			color: var(--c-text);
		}
	`,
})
export class ProjectRepositoryComponent {
	protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
	private _timer?: ReturnType<typeof setTimeout>;
	/** Only the answer to the latest search is shown. */
	private _search = 0;

	protected readonly github = inject(GithubAccountsService);
	protected readonly saved = inject(ProjectRepositoriesService);
	private readonly _projects = inject(AccountProjectsService);
	private readonly _project = computed(() => this._projects.projects()?.find((item) => item.id === this.id));
	protected readonly ofOrganization = computed(() => !!this._project()?.orgId);
	/** Nothing until it is known whose project it is. */
	protected readonly accounts = computed(() => (this._project() ? this.github.list(this._project()!.orgId ?? '') : []));
	/** Those of the person that this organization does not have. */
	protected readonly mine = computed(() => {
		const known = new Set(this.accounts().map((item) => item.toLowerCase()));

		return this.ofOrganization() ? this.github.list('').filter((item) => !known.has(item.toLowerCase())) : [];
	});
	protected readonly text = signal('');
	protected readonly found = signal<Repository[]>([]);
	protected readonly searching = signal(false);
	protected readonly searchError = signal('');
	protected readonly adding = signal(false);
	protected readonly accountError = signal('');
	protected readonly linkMessage = signal('');
	protected readonly added = computed(() => new Set(this.saved.list(this.id).map((item) => item.toLowerCase())));
	private readonly _accounts = computed(() => this.accounts().join(' '));

	constructor() {
		effect(() => {
			void this.github.copy();
		});
		effect(() => {
			const accounts = this._accounts();
			const text = this.text();

			untracked(() => this._plan(accounts ? accounts.split(' ') : [], text));
		});
		inject(DestroyRef).onDestroy(() => clearTimeout(this._timer));
	}

	protected async addAccount(event: Event, input: HTMLInputElement): Promise<void> {
		event.preventDefault();

		const typed = input.value;
		const name = parseAccount(typed);
		const project = this._project();

		if (!project) {
			return;
		}

		if (!name) {
			this.accountError.set('Enter a GitHub name.');
			return;
		}

		this.accountError.set('');

		// Already in the list, however it is written: nothing to ask GitHub.
		if (this.accounts().some((item) => item.toLowerCase() === name.toLowerCase())) {
			input.value = '';
			return;
		}

		this.adding.set(true);
		try {
			// The next name may be typed already.
			if ((await this.github.add(project.orgId ?? '', await findAccount(name))) && input.value === typed) {
				input.value = '';
			}
		} catch (error) {
			this.accountError.set(error instanceof GithubError ? error.message : 'GitHub did not answer. Try again.');
		} finally {
			this.adding.set(false);
		}
	}

	protected share(name: string): void {
		void this.github.add(this._project()?.orgId ?? '', name);
	}

	protected removeAccount(name: string): void {
		void this.github.remove(this._project()?.orgId ?? '', name);
	}

	protected async addLink(event: Event, input: HTMLInputElement): Promise<void> {
		event.preventDefault();

		const typed = input.value;
		const repository = parseRepository(typed);

		if (!repository) {
			this.linkMessage.set('Paste a GitHub repository link.');
			return;
		}

		this.linkMessage.set('');

		if (await this.saved.add(this.id, repository)) {
			this.linkMessage.set('Added');

			// The next link may be typed already.
			if (input.value === typed) {
				input.value = '';
			}
		}
	}

	protected add(repository: string): void {
		void this.saved.add(this.id, repository);
	}

	private _plan(accounts: string[], text: string): void {
		clearTimeout(this._timer);

		const search = ++this._search;

		this.searchError.set('');
		this.searching.set(accounts.length > 0);

		if (!accounts.length) {
			this.found.set([]);
			return;
		}

		this._timer = setTimeout(async () => {
			try {
				const found = await searchRepositories(accounts, text);

				if (search === this._search) {
					this.found.set(found);
				}
			} catch (error) {
				if (search === this._search) {
					this.found.set([]);
					this.searchError.set(error instanceof GithubError ? error.message : 'GitHub did not answer. Try again.');
				}
			} finally {
				if (search === this._search) {
					this.searching.set(false);
				}
			}
		}, SEARCH_DELAY_MS);
	}
}
