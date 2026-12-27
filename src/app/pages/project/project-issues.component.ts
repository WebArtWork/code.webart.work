import { Component, computed, effect, input, signal, untracked } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { openIssues, type Issue } from '../../feature/github/github.api';
import { injectIssueStates } from '../../feature/issues/issue-states';
import { ISSUE_STATE_LABELS, issueKey } from '../../feature/issues/issue-state.utils';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** The open GitHub issues of a project's repositories. */
@Component({
	selector: 'app-project-issues',
	imports: [RouterLink, RouterLinkActive, TrPipe],
	template: `
		<section class="app-card mt-4 p-5">
			<div class="flex items-center gap-2">
				<h2 class="min-w-0 flex-1 text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Issues' | tr }}</h2>
				<button class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" [disabled]="checking()" (click)="check()" [attr.aria-label]="('Refresh' | tr) + ': ' + ('Issues' | tr)" type="button">
					<span class="material-symbols-outlined text-[20px]" [class.animate-spin]="checking()" aria-hidden="true">refresh</span>
				</button>
			</div>
			@for (issue of issues() ?? []; track issue.url) {
				<a class="theme-interactive theme-focus flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-2 py-2 text-sm" [routerLink]="['/project', projectId(), 'issue', ...issue.repository.split('/'), issue.number]" routerLinkActive="bg-[var(--c-bg-tertiary)] font-medium" ariaCurrentWhenActive="page">
					<span class="min-w-0 flex-1 basis-60 truncate">{{ issue.title }}</span>
					@if (progress.states(); as states) {
						<span class="app-badge">{{ labels[states[issueKey(issue.repository, issue.number)] ?? 'new'] | tr }}</span>
					}
					@for (label of issue.labels; track $index) {
						<span class="app-badge">{{ label }}</span>
					}
					@if (issue.comments) {
						<span class="inline-flex items-center gap-1 text-xs text-[var(--c-text-muted)]">
							<span class="material-symbols-outlined text-[16px]" aria-hidden="true">chat_bubble</span>
							<span class="sr-only">{{ 'Comments' | tr }}:</span>
							{{ issue.comments }}
						</span>
					}
					<span class="text-xs text-[var(--c-text-muted)]">{{ issue.repository }} #{{ issue.number }}</span>
				</a>
			} @empty {
				<!-- When no repository answered, only the line below is true. -->
				@if (!issues() || unchecked().length < repositories().length) {
					<p class="text-sm text-[var(--c-text)]">{{ (issues() ? 'No open issues.' : checking() ? 'Loading…' : 'Press refresh to look for open issues.') | tr }}</p>
				}
			}
			@if (progress.error()) {
				<p class="app-alert mt-2" role="alert">{{ progress.error() | tr }}</p>
			}
			@if (unchecked().length) {
				<p class="mt-2 text-sm text-[var(--c-text-muted)]">{{ 'Could not check' | tr }}: {{ unchecked().join(', ') }}</p>
			}
		</section>
	`,
})
export class ProjectIssuesComponent {
	readonly projectId = input.required<string>();
	readonly repositories = input.required<string[]>();
	private readonly _repositoryList = computed(() => this.repositories().join(' '));

	protected readonly progress = injectIssueStates(this.projectId);
	protected readonly labels = ISSUE_STATE_LABELS;
	protected readonly issueKey = issueKey;

	/** null until GitHub has answered. */
	protected readonly issues = signal<Issue[] | null>(null);
	protected readonly unchecked = signal<string[]>([]);
	protected readonly checking = signal(false);
	/** Only the answer to the latest check is shown. */
	private _check = 0;

	constructor() {
		effect(() => {
			this._repositoryList();
			untracked(() => {
				this.issues.set(null);
				this.unchecked.set([]);
				void this.check();
			});
		});
	}

	protected async check(): Promise<void> {
		const check = ++this._check;

		this.checking.set(true);
		const { items, failed } = await openIssues(this.repositories());

		if (check === this._check) {
			this.issues.set(items);
			this.unchecked.set(failed);
			this.checking.set(false);
		}
	}
}
