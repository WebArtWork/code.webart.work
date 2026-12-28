import { Component, computed, effect, inject, input, numberAttribute, resource, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { map } from 'rxjs';
import { AgentSelectComponent } from '../../feature/choice/agent-select.component';
import { ProjectAgentsService, REVIEWER } from '../../feature/choice/project-agents.service';
import { RelayRemoteService } from '../../feature/relay/relay.remote.service';
import { parseSharedId } from '../../feature/relay/relay.shared';
import { githubErrorText, pullRequestDetails, type PullRequest } from '../../feature/github/github.api';
import { REVIEW_LABELS, reviewStatus } from '../../feature/review/review.model';
import { ReviewService } from '../../feature/review/review.service';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { GithubColumnComponent } from './github-column.component';
import { PullReviewsComponent } from './pull-reviews.component';

/** A pull request in the project's second column: what it changes, wawCode's review of it and the reviews on GitHub. */
@Component({
	imports: [AgentSelectComponent, ButtonDirective, GithubColumnComponent, PullReviewsComponent, RouterLink, TrPipe],
	host: { class: 'flex min-h-0 flex-1' },
	template: `
		<app-github-column
			[name]="repository() + ' #' + number()"
			[url]="'https://github.com/' + repository() + '/pull/' + number()"
			[loading]="details.isLoading()"
			[error]="error()"
			[title]="pull()?.title ?? ''"
			[state]="pull()?.state ?? 'open'"
			[author]="pull()?.author ?? ''"
			[createdAt]="pull()?.createdAt ?? ''"
			(refresh)="details.reload()"
		>
			@if (pull(); as item) {
				<p class="mt-2 break-words text-sm text-[var(--c-text-muted)]">
					<span class="mono">{{ item.from }}</span> → <span class="mono">{{ item.into }}</span> · {{ item.files }} {{ 'files' | tr }} · +{{ item.additions }} −{{ item.deletions }}
				</p>

				<section class="app-card mt-4 p-4">
					<div class="flex flex-wrap items-center gap-2">
						<h2 class="column-title min-w-0 flex-1">{{ 'Review by wawCode' | tr }}</h2>
						@if (status(); as current) {
							<span class="app-badge" [class.app-badge--success]="current === 'passed'" role="status">{{ labels[current] | tr }}</span>
						}
						<app-agent-select [key]="reviewer" [projectId]="projectId()" [remote]="true" [label]="'Agent for reviews' | tr" />
						<button wbutton type="secondary" [outlined]="true" [isMultipleClicksAllowed]="true" [disabled]="status() === 'reviewing'" (wClick)="codeReview(item)">
							{{ (status() && status() !== 'reviewing' ? 'Review again' : 'Code review') | tr }}
						</button>
					</div>
					@if (noDevice() && hasDevices()) {
						<p class="mt-2 text-sm">{{ 'Choose the agent for reviews above.' | tr }}</p>
					} @else if (noDevice()) {
						<p class="mt-2 text-sm">
							{{ 'Add a device to run a review.' | tr }}
							<a class="theme-focus underline" routerLink="/devices" [queryParams]="{ next: router.url }">{{ 'Add a device' | tr }}</a>
						</p>
					}
					@if (sharedReviewer(); as name) {
						<p class="mt-2 break-words text-sm text-[var(--c-text-muted)]">{{ 'The title and the changes go to the computer of another member, who can read them:' | tr }} {{ name }}</p>
					}
					@if (review()?.by; as by) {
						<p class="mt-2 break-words text-sm">{{ 'Shared model:' | tr }} {{ by }}</p>
					}
					@if (review()?.text; as text) {
						<p class="mt-3 whitespace-pre-wrap break-words text-sm">{{ review()?.status === 'failed' ? (text | tr) : text }}</p>
					} @else if (!status() && !sharedReviewer()) {
						<p class="mt-2 text-sm text-[var(--c-text-muted)]">{{ 'Reads the changes on your device and reports problems.' | tr }}</p>
					}
				</section>

				<h2 class="column-title mb-2 mt-6">{{ 'Reviews on GitHub' | tr }}</h2>
				<app-pull-reviews class="block" [pull]="item" />

				<h2 class="column-title mb-2 mt-6">{{ 'Description' | tr }}</h2>
				<p class="whitespace-pre-wrap break-words text-sm">{{ item.text || ('No description.' | tr) }}</p>
			}
		</app-github-column>
	`,
	styles: `
		.column-title {
			font-size: 0.875rem;
			font-weight: 600;
			color: var(--c-text-strong);
		}
	`,
})
export class ProjectPullComponent {
	/** From the route: pull/:owner/:name/:number. */
	readonly owner = input.required<string>();
	readonly name = input.required<string>();
	readonly number = input.required({ transform: numberAttribute });

	protected readonly router = inject(Router);
	protected readonly projectId = toSignal(inject(ActivatedRoute).parent!.paramMap.pipe(map((params) => params.get('id') ?? '')), { initialValue: '' });
	private readonly _reviews = inject(ReviewService);
	private readonly _agents = inject(ProjectAgentsService);
	protected readonly labels = REVIEW_LABELS;
	protected readonly reviewer = REVIEWER;
	protected readonly repository = computed(() => `${this.owner()}/${this.name()}`);
	protected readonly details = resource({
		params: () => ({ repository: this.repository(), number: this.number() }),
		loader: ({ params }) => pullRequestDetails(params.repository, params.number),
	});
	protected readonly pull = computed(() => (this.details.hasValue() ? this.details.value() : undefined));
	protected readonly error = computed(() => (this.details.error() ? githubErrorText(this.details.error()) : ''));
	protected readonly review = computed(() => this._reviews.review(this.pull()?.url ?? ''));
	protected readonly status = computed(() => {
		const review = this.review();
		const pull = this.pull();

		return review && pull ? reviewStatus(review, pull.headSha) : null;
	});
	private readonly _remote = inject(RelayRemoteService);
	protected readonly hasDevices = computed(() => this._remote.all().some((machine) => machine.online));
	/** The computer of another member that is chosen for reviews. */
	protected readonly sharedReviewer = computed(() => {
		const id = this._agents.remote(REVIEWER);

		return parseSharedId(id) ? (this._remote.agent(id)?.name ?? '…') : '';
	});
	/** The review found no agent. */
	protected readonly noDevice = signal(false);

	constructor() {
		// The router keeps this page when another pull request is opened.
		effect(() => {
			this.repository();
			this.number();
			untracked(() => this.noDevice.set(false));
		});
	}

	protected async codeReview(pull: PullRequest): Promise<void> {
		this.noDevice.set(false);

		const started = await this._reviews.start(pull);

		if (this.pull()?.url === pull.url) {
			this.noDevice.set(!started);
		}
	}
}
