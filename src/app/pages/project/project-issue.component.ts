import { Component, computed, input, numberAttribute, resource } from '@angular/core';
import { githubErrorText, issueDetails } from '../../feature/github/github.api';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { GithubColumnComponent } from './github-column.component';

/** An issue in the project's second column: its labels, description and comments. */
@Component({
	imports: [GithubColumnComponent, TrPipe],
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
			@if (issue(); as item) {
				@if (item.labels.length) {
					<p class="mt-2 flex flex-wrap gap-2">
						@for (label of item.labels; track $index) {
							<span class="app-badge">{{ label }}</span>
						}
					</p>
				}
				<p class="mt-4 whitespace-pre-wrap break-words text-sm">{{ item.text || ('No description.' | tr) }}</p>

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

	protected readonly repository = computed(() => `${this.owner()}/${this.name()}`);
	protected readonly details = resource({
		params: () => ({ repository: this.repository(), number: this.number() }),
		loader: ({ params }) => issueDetails(params.repository, params.number),
	});
	protected readonly issue = computed(() => (this.details.hasValue() ? this.details.value() : undefined));
	protected readonly error = computed(() => (this.details.error() ? githubErrorText(this.details.error()) : ''));
}
