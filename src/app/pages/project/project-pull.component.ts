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
import { injectFindings } from '../../feature/findings/findings';
import { NoteDraftComponent } from '../../feature/findings/note-draft.component';
import { ReviewFindingsComponent } from '../../feature/findings/review-findings.component';
import { REVIEW_LABELS, reviewStatus } from '../../feature/review/review.model';
import { NO_REVIEWER, ReviewService } from '../../feature/review/review.service';
import { injectProjectOwner } from '../../feature/projects/project-owner';
import { sameModelElsewhere } from '../../feature/tasks/authors';
import { pullRequestWorkers } from '../../feature/tasks/task.api';
import type { Worker } from '../../feature/tasks/worker';
import { WorkerService } from '../../feature/tasks/worker.service';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { GithubColumnComponent } from './github-column.component';
import { PullReviewsComponent } from './pull-reviews.component';

/** A pull request in the project's second column: what it changes, wawCode's review of it and the reviews on GitHub. */
@Component({
	imports: [AgentSelectComponent, ButtonDirective, GithubColumnComponent, NoteDraftComponent, PullReviewsComponent, ReviewFindingsComponent, RouterLink, TrPipe],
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
						<app-agent-select [key]="reviewer" [projectId]="projectId()" [remote]="true" [strict]="true" [authors]="authors() ?? []" [label]="'Agent for reviews' | tr" />
						<button wbutton type="secondary" [outlined]="true" [isMultipleClicksAllowed]="true" [disabled]="status() === 'reviewing'" (wClick)="codeReview(item)">
							{{ (status() && status() !== 'reviewing' ? 'Review again' : 'Code review') | tr }}
						</button>
					</div>
					@if (authors(); as list) {
						<p class="mt-2 break-words text-sm text-[var(--c-text-muted)]">
							@if (list.length) {
								{{ 'Done by' | tr }}: {{ authorNames() }}
							} @else {
								{{ 'Author unknown: no task is linked to this pull request.' | tr }}
							}
						</p>
						@if (sameModel()) {
							<p class="mt-2 text-sm" role="status">{{ 'The same model wrote this. It may miss its own mistakes.' | tr }}</p>
						}
					}
					@if (refusal(); as text) {
						<p class="app-alert mt-2" role="alert">{{ text | tr }}</p>
					}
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
					@if (review()?.status === 'failed') {
						<p class="mt-3 whitespace-pre-wrap break-words text-sm">{{ review()!.text | tr }}</p>
					} @else if (review()?.text) {
						<app-review-findings [review]="review()!" [pullUrl]="item.url" [store]="findings" />
					} @else if (!status() && !sharedReviewer()) {
						<p class="mt-2 text-sm text-[var(--c-text-muted)]">{{ 'Reads the changes on your device and reports problems.' | tr }}</p>
					}
				</section>
				<app-note-draft [marks]="findings.marks() ?? []" [orgId]="orgId()" />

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
	private readonly _workers = inject(WorkerService);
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
	private readonly _owner = injectProjectOwner(this.projectId);
	protected readonly orgId = computed(() => {
		const owner = this._owner.key() ? this._owner.owner() : null;

		return owner && 'orgId' in owner ? owner.orgId : '';
	});
	protected readonly findings = injectFindings(this.projectId);
	private readonly _authors = resource({
		params: () => {
			const url = this.pull()?.url;

			return url && this._owner.key() ? { url, key: this._owner.key(), projectId: this.projectId() } : undefined;
		},
		loader: ({ params }) => this._workersOf(params.url, this._owner.owner(), params.projectId),
	});
	/** Who did this work; undefined until that is known. */
	protected readonly authors = computed(() => (this._authors.hasValue() ? this._authors.value() : undefined));
	protected readonly authorNames = computed(() => [...new Set((this.authors() ?? []).map((author) => `${author.agent}, ${author.device}`))].join('; '));
	protected readonly sameModel = computed(() => {
		const reviewer = this._workers.chosen(REVIEWER);

		return !!reviewer && sameModelElsewhere(this.authors() ?? [], reviewer);
	});
	/** Why the review did not start. */
	protected readonly refusal = signal('');
	/** The review found no agent. */
	protected readonly noDevice = signal(false);

	constructor() {
		// The router keeps this page when another pull request is opened. Another reviewer needs no old refusal.
		effect(() => {
			this._agents.chosen(REVIEWER);
			this.repository();
			this.number();
			untracked(() => {
				this.noDevice.set(false);
				this.refusal.set('');
			});
		});
	}

	protected async codeReview(pull: PullRequest): Promise<void> {
		this.noDevice.set(false);
		this.refusal.set('');

		// Asked again at the start: a task may have been linked since the page opened.
		// In the project of the click, also when the person opens another project meanwhile.
		const [owner, projectId] = [this._owner.owner(), this.projectId()];
		const reviewer = this._agents.chosen(REVIEWER);
		const reason = await this._reviews.start(pull, () => this._workersOf(pull.url, owner, projectId), owner);

		// Another reviewer may have been chosen meanwhile: this answer is not about them.
		if (this.pull()?.url === pull.url && this.projectId() === projectId && this._agents.chosen(REVIEWER) === reviewer) {
			this.noDevice.set(reason === NO_REVIEWER);
			this.refusal.set(reason === NO_REVIEWER ? '' : reason);
		}
	}

	private _workersOf(url: string, owner = this._owner.owner(), projectId = this.projectId()): Promise<Worker[]> {
		return owner ? pullRequestWorkers(owner, projectId, url) : Promise.reject(new Error('The project is not known.'));
	}
}
