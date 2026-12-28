import { Component, computed, inject, input, numberAttribute, resource } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map, of } from 'rxjs';
import { githubErrorText, issueDetails } from '../../feature/github/github.api';
import { IssueProgressComponent } from '../../feature/issues/issue-progress.component';
import { injectIssueStates } from '../../feature/issues/issue-states';
import { issueKey } from '../../feature/issues/issue-state.utils';
import { IssueTasksComponent } from '../../feature/tasks/issue-tasks.component';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { GithubColumnComponent } from './github-column.component';

/** An issue in the project's second column: its labels, description and comments. */
@Component({
	imports: [GithubColumnComponent, IssueProgressComponent, IssueTasksComponent, TrPipe],
	host: { class: 'flex min-h-0 flex-1' },
	template: `
		<app-github-column
			[name]="repository() + ' #' + number()"
			[url]="'https://github.com/' + repository() + '/issues/' + number()"
			[loading]="details.isLoading()"
			[error]="error()"
			[title]="issue()?.title ?? ''"
			[state]="issue()?.state ?? 'open'"
			[author]="issue()?.author ?? ''"
			[createdAt]="issue()?.createdAt ?? ''"
			(refresh)="details.reload()"
		>
			@if (progress.error()) {
				<p class="app-alert mt-3" role="alert">{{ progress.error() | tr }}</p>
			}
			@if (progress.states(); as states) {
				<app-issue-progress class="mt-3" [state]="states[key()] ?? 'new'" (moved)="progress.save(key(), $event)" />
			}
			@if (issue(); as item) {
				@if (item.labels.length) {
					<p class="mt-2 flex flex-wrap gap-2">
						@for (label of item.labels; track $index) {
							<span class="app-badge">{{ label }}</span>
						}
					</p>
				}
				<p class="mt-4 whitespace-pre-wrap break-words text-sm">{{ item.text || ('No description.' | tr) }}</p>

				@if (progress.states(); as states) {
					<app-issue-tasks class="mt-6" [projectId]="projectId()" [issueKey]="key()" [issue]="item" [known]="!!states[key()]" />
				}

				<h2 class="mb-2 mt-6 text-sm font-semibold text-[var(--c-text-strong)]">{{ 'Comments' | tr }}</h2>
				<div class="grid gap-3">
					@for (comment of item.thread; track comment.id) {
						<article class="app-card min-w-0 p-4 text-sm">
							<header class="flex flex-wrap items-center gap-2">
								<a class="theme-focus font-semibold underline" [href]="comment.url" target="_blank" rel="noopener">{{ comment.author }}</a>
								<time class="text-xs text-[var(--c-text-muted)]" [attr.datetime]="comment.at">{{ comment.at.slice(0, 10) }}</time>
							</header>
							<p class="mt-2 whitespace-pre-wrap break-words">{{ comment.text }}</p>
						</article>
					} @empty {
						<p class="text-sm">{{ 'No comments yet.' | tr }}</p>
					}
				</div>
			}
		</app-github-column>
	`,
})
export class ProjectIssueComponent {
	/** From the route: issue/:owner/:name/:number. */
	readonly owner = input.required<string>();
	readonly name = input.required<string>();
	readonly number = input.required({ transform: numberAttribute });

	/** The project of the page this column is in. */
	protected readonly projectId = toSignal(inject(ActivatedRoute).parent?.paramMap.pipe(map((params) => params.get('id') ?? '')) ?? of(''), { initialValue: '' });
	protected readonly progress = injectIssueStates(this.projectId);
	protected readonly key = computed(() => issueKey(this.repository(), this.number()));

	protected readonly repository = computed(() => `${this.owner()}/${this.name()}`);
	protected readonly details = resource({
		params: () => ({ repository: this.repository(), number: this.number() }),
		loader: ({ params }) => issueDetails(params.repository, params.number),
	});
	protected readonly issue = computed(() => (this.details.hasValue() ? this.details.value() : undefined));
	protected readonly error = computed(() => (this.details.error() ? githubErrorText(this.details.error()) : ''));
}
