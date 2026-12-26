import { Component, effect, input, signal, untracked } from '@angular/core';
import { githubReviews, GithubError, type PullRequest } from '../../feature/github/github.api';
import { REVIEW_STATE_LABELS, type PullReview } from '../../feature/github/github.reviews';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** The reviews of one pull request on GitHub, with their findings and replies. Read when it opens. */
@Component({
	selector: 'app-pull-reviews',
	imports: [TrPipe],
	template: `
		<div class="mx-2 my-2 grid gap-3" [attr.aria-busy]="loading()">
			@if (error()) {
				<p class="text-sm" role="alert">{{ error() | tr }}</p>
			}
			@for (review of reviews() ?? []; track review.id) {
				<article class="min-w-0 rounded-xl bg-[var(--c-bg-primary)] p-3 text-sm">
					<header class="flex flex-wrap items-center gap-2">
						<a class="theme-focus font-semibold underline" [href]="review.url" target="_blank" rel="noopener">{{ review.author }}</a>
						<span class="app-badge" [class.app-badge--success]="review.state === 'approved'" [class.app-badge--danger]="review.state === 'changes'">{{ labels[review.state] | tr }}</span>
						<time class="text-xs text-[var(--c-text-muted)]" [attr.datetime]="review.at">{{ review.at.slice(0, 10) }}</time>
					</header>
					@if (review.text) {
						<p class="mt-2 whitespace-pre-wrap break-words">{{ review.text }}</p>
					}
					@for (finding of review.findings; track finding.id) {
						<div class="mt-3 border-t border-[var(--c-border)] pt-3">
							<div class="flex flex-wrap items-center gap-2">
								<a class="theme-focus min-w-0 break-all font-mono text-xs underline" [href]="finding.url" target="_blank" rel="noopener">{{ finding.path }}{{ finding.line ? ':' + finding.line : '' }}</a>
								@if (finding.outdated) {
									<span class="app-badge">{{ 'Outdated' | tr }}</span>
								} @else if (!finding.replies.length) {
									<span class="app-badge app-badge--warning">{{ 'No reply' | tr }}</span>
								}
							</div>
							<p class="mt-1 whitespace-pre-wrap break-words">{{ finding.text }}</p>
							@for (reply of finding.replies; track reply.id) {
								<p class="mt-2 whitespace-pre-wrap break-words border-l-2 border-[var(--c-border)] pl-3">
									<span class="font-semibold">{{ reply.author }}:</span> {{ reply.text }}
								</p>
							}
						</div>
					}
				</article>
			} @empty {
				@if (!error()) {
					<p class="text-sm">{{ (reviews() ? 'No reviews on GitHub yet.' : 'Loading…') | tr }}</p>
				}
			}
		</div>
	`,
})
export class PullReviewsComponent {
	/** A refresh of the list gives a new object, which reads the reviews again. */
	readonly pull = input.required<PullRequest>();

	protected readonly labels = REVIEW_STATE_LABELS;
	/** null until GitHub has answered. */
	protected readonly reviews = signal<PullReview[] | null>(null);
	protected readonly loading = signal(false);
	protected readonly error = signal('');
	/** Only the answer to the latest request is shown. */
	private _check = 0;

	constructor() {
		effect(() => {
			const pull = this.pull();

			untracked(() => void this._load(pull));
		});
	}

	private async _load(pull: PullRequest): Promise<void> {
		const check = ++this._check;

		this.loading.set(true);
		this.error.set('');

		try {
			const reviews = await githubReviews(pull.repository, pull.number);

			if (check === this._check) {
				this.reviews.set(reviews);
			}
		} catch (error) {
			if (check === this._check) {
				this.error.set(error instanceof GithubError ? error.message : 'GitHub did not answer. Try again.');
			}
		} finally {
			if (check === this._check) {
				this.loading.set(false);
			}
		}
	}
}
