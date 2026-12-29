import { Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { agentError } from '../../shared/agent-error/agent-error';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { AgentSelectComponent } from '../choice/agent-select.component';
import { ChoiceService } from '../choice/choice.service';
import { ProjectAgentsService } from '../choice/project-agents.service';
import { ProjectRepositoriesService } from '../projects/project-repositories.service';
import { openPullRequests, type PullRequest } from '../github/github.api';
import { RelayRemoteService } from '../relay/relay.remote.service';
import { deliveryKey, planKey, readPlan, writePlan, type PlanSession } from './plan-memory';
import { SessionLauncher } from './session-launcher';
import { agentLabel } from '../relay/model-label';
import { cleanDraft, parsePlan, planPrompt, TASK_LIMIT, TASK_STATE_LABELS, TASK_STATES, TASK_TEXT_MAX, TASK_TITLE_MAX, taskPrompt, type AgentTask, type IssueText, type TaskDraft, type TaskState } from './task.model';
import { injectTasks } from './tasks';
import type { Worker } from './worker';
import { WorkerService } from './worker.service';

/** The choice of a task's agent, until it starts. */
const choiceKey = (task: AgentTask) => `task:${task.id}`;

/** The tasks of an issue: a session suggests them, a person edits and saves them, and each runs on its own LLM and device. */
@Component({
	selector: 'app-issue-tasks',
	imports: [AgentSelectComponent, ButtonDirective, RouterLink, TrPipe],
	host: { class: 'app-card block p-4' },
	template: `
		<div class="flex flex-wrap items-center gap-2">
			<h2 class="min-w-0 flex-1 basis-28 text-sm font-semibold text-[var(--c-text-strong)]">{{ 'Tasks' | tr }}</h2>
			<app-agent-select [key]="projectId()" [projectId]="projectId()" [remote]="true" [strict]="true" [label]="'Agent for the plan' | tr" />
			<button wbutton type="secondary" [outlined]="true" [isMultipleClicksAllowed]="true" [disabled]="busy() !== ''" (wClick)="plan()">{{ (planned() ? 'Plan again' : 'Plan tasks') | tr }}</button>
		</div>
		@if (planned(); as session) {
			<p class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
				<a class="theme-focus underline" [routerLink]="session.link">{{ 'Open the planning session' | tr }}</a>
				<button class="theme-focus min-h-11 underline" [disabled]="busy() !== ''" (click)="readTasks()" type="button">{{ 'Read the tasks from it' | tr }}</button>
			</p>
		}
		@if (problem() || store.error(); as text) {
			<p class="app-alert mt-3" role="alert">{{ text | tr }}</p>
		}
		@if (notice(); as text) {
			<p class="mt-3 text-sm" role="status">{{ text | tr }}</p>
		}

		@if (drafts(); as list) {
			<fieldset class="mt-4 grid min-w-0 gap-3" [disabled]="busy() === 'save'">
				@for (draft of list; track draft) {
					<fieldset class="grid gap-2 rounded-xl border border-[var(--c-border)] p-3">
						<div class="flex gap-2">
							<input class="field min-w-0 flex-1" [attr.maxlength]="titleMax" [value]="draft.title" (input)="draft.title = $any($event.target).value" [attr.aria-label]="('Title of the task' | tr) + ' ' + ($index + 1)" [placeholder]="'Title of the task' | tr" />
							<button class="theme-interactive theme-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full" (click)="removeDraft(draft)" [attr.aria-label]="('Remove' | tr) + ' ' + ($index + 1)" type="button">
								<span class="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
							</button>
						</div>
						<textarea class="field min-h-24" [attr.maxlength]="textMax" [value]="draft.text" (input)="draft.text = $any($event.target).value" [attr.aria-label]="('What to do and how to check it' | tr) + ' ' + ($index + 1)" [placeholder]="'What to do and how to check it' | tr"></textarea>
					</fieldset>
				}
				<div class="flex flex-wrap gap-2">
					<button wbutton [isMultipleClicksAllowed]="true" [disabled]="busy() !== ''" (wClick)="save()">{{ 'Save tasks' | tr }}</button>
					@if (list.length < limit) {
						<button wbutton type="secondary" [outlined]="true" [isMultipleClicksAllowed]="true" (wClick)="addDraft()">{{ 'Add a task' | tr }}</button>
					}
					<button wbutton type="secondary" [outlined]="true" [isMultipleClicksAllowed]="true" (wClick)="drafts.set(null)">{{ 'Cancel' | tr }}</button>
				</div>
			</fieldset>
		}

		<ul class="mt-3 grid gap-3" role="list">
			@for (task of store.tasks() ?? []; track task.id) {
				<li class="min-w-0 rounded-xl border border-[var(--c-border)] p-3 text-sm">
					<div class="flex flex-wrap items-center gap-2">
						<h3 class="min-w-0 flex-1 basis-40 break-words font-medium text-[var(--c-text-strong)]">{{ task.title }}</h3>
						<select class="field" [attr.aria-label]="('State' | tr) + ': ' + task.title" (change)="setState(task, $any($event.target).value)">
							@for (state of states; track state) {
								<option [value]="state" [selected]="state === task.state">{{ labels[state] | tr }}</option>
							}
						</select>
						@if (!task.worker || !task.pullUrl) {
							<button class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" (click)="remove(task)" [attr.aria-label]="(removing() === task.id ? 'Delete for good' : 'Delete' | tr) + ': ' + task.title" type="button">
								<span class="material-symbols-outlined text-[20px]" [class.text-red-600]="removing() === task.id" aria-hidden="true">{{ removing() === task.id ? 'delete_forever' : 'delete' }}</span>
							</button>
						}
					</div>
					@if (removing() === task.id) {
						<p class="mt-1" role="status">{{ 'Press again to delete the task.' | tr }}</p>
					}
					@if (task.text) {
						<p class="mt-2 whitespace-pre-wrap break-words">{{ task.text }}</p>
					}
					@if (task.worker; as worker) {
						<p class="mt-2 break-words text-[var(--c-text-muted)]">{{ 'Done by' | tr }}: {{ agentLabel(worker.agent, worker.model) }}, {{ worker.device }}</p>
						@if (unsent().has(task.id) && busy() !== task.id) {
							<button class="mt-2" wbutton size="small" [isMultipleClicksAllowed]="true" [disabled]="busy() !== ''" (wClick)="resend(task)">{{ 'Send the task again' | tr }}</button>
						}
						<div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
							@if (sessionLink(task, worker); as link) {
								<a class="theme-focus underline" [routerLink]="link">{{ 'Open the session' | tr }}</a>
							}
							@if (task.pullUrl) {
								@if (pullLink(task.pullUrl); as link) {
									<a class="theme-focus break-all underline" [routerLink]="link">{{ 'Pull request' | tr }} {{ task.pullUrl.split('/').slice(3, 5).join('/') }} #{{ task.pullUrl.split('/').at(-1) }}</a>
								}
								<button class="theme-focus min-h-11 underline" (click)="link(task, '')" type="button">{{ 'Unlink' | tr }}</button>
							} @else if (linking() === task.id) {
								@if (pulls(); as list) {
									@if (list.length) {
										<select class="field max-w-full" [attr.aria-label]="'Pull request' | tr" (change)="link(task, $any($event.target).value)">
											<option value="" selected disabled>{{ 'Choose a pull request' | tr }}</option>
											@for (pull of list; track pull.url) {
												<option [value]="pull.url">{{ pull.repository }} #{{ pull.number }}: {{ pull.title }}</option>
											}
										</select>
									} @else {
										<span role="status">{{ 'No open pull requests.' | tr }}</span>
									}
								} @else {
									<span role="status">{{ 'Loading…' | tr }}</span>
								}
							} @else {
								<button class="theme-focus min-h-11 underline" (click)="choosePull(task)" type="button">{{ 'Add its pull request' | tr }}</button>
							}
						</div>
					} @else {
						<div class="mt-2 flex flex-wrap items-center gap-2">
							<app-agent-select [key]="choiceKey(task)" [projectId]="projectId()" [remote]="true" [shared]="false" [strict]="true" [label]="('Agent for the task' | tr) + ' ' + task.title" />
							<button wbutton size="small" [isMultipleClicksAllowed]="true" [disabled]="busy() !== ''" (wClick)="start(task)">{{ 'Start' | tr }}</button>
						</div>
					}
				</li>
			} @empty {
				@if (store.tasks() && !drafts()) {
					<li class="text-sm">{{ 'No tasks yet. Let an agent plan them, or add them by hand.' | tr }}</li>
				}
			}
		</ul>
		@if (!drafts() && store.tasks()) {
			<button class="mt-3" wbutton type="secondary" [outlined]="true" [isMultipleClicksAllowed]="true" (wClick)="addDraft()">{{ 'Add a task' | tr }}</button>
		}
	`,
	styles: `
		.field {
			min-height: 2.75rem;
			padding: 0.5rem 0.75rem;
			border: 1px solid var(--c-border);
			border-radius: var(--radius);
			background: var(--c-bg-primary);
			color: var(--c-text);
		}
	`,
})
export class IssueTasksComponent {
	protected readonly agentLabel = agentLabel;
	readonly projectId = input.required<string>();
	/** The key of the issue's document. */
	readonly issueKey = input.required<string>();
	readonly issue = input.required<IssueText>();
	/** The issue has a document of its own already. */
	readonly known = input.required<boolean>();

	private readonly _router = inject(Router);
	private readonly _destroy = inject(DestroyRef);
	private readonly _launcher = inject(SessionLauncher);
	private readonly _agents = inject(ProjectAgentsService);
	private readonly _choice = inject(ChoiceService);
	private readonly _repositories = inject(ProjectRepositoriesService);
	private readonly _remote = inject(RelayRemoteService);
	private readonly _workers = inject(WorkerService);

	protected readonly store = injectTasks(this.projectId, this.issueKey);
	protected readonly states = TASK_STATES;
	protected readonly labels = TASK_STATE_LABELS;
	protected readonly limit = TASK_LIMIT;
	protected readonly titleMax = TASK_TITLE_MAX;
	protected readonly textMax = TASK_TEXT_MAX;
	protected readonly choiceKey = choiceKey;

	/** What runs now: `plan`, `read`, `save` or the id of a task. */
	protected readonly busy = signal('');
	protected readonly problem = signal('');
	protected readonly notice = signal('');
	/** Tasks that are not saved yet; the person edits them in place. */
	protected readonly drafts = signal<TaskDraft[] | null>(null);
	protected readonly planned = signal<PlanSession | null>(null);
	/** The task whose delete button was pressed once. */
	protected readonly removing = signal('');
	/** The task that is getting its pull request. */
	protected readonly linking = signal('');
	private readonly _delivered = signal(0);
	/** Started tasks whose text did not reach their agent. Kept on this device, so a reload does not lose them. */
	protected readonly unsent = computed(() => {
		this._delivered();

		return new Map(
			(this.store.tasks() ?? []).flatMap((task) => {
				const session = readPlan(deliveryKey(this._planKey(), task.id));

				return session && session.sessionId === task.sessionId ? [[task.id, session] as const] : [];
			}),
		);
	});
	protected readonly pulls = signal<PullRequest[] | null>(null);
	private readonly _planKey = computed(() => planKey(this.projectId(), this.issueKey()));

	constructor() {
		// The router keeps this page when another issue is opened.
		effect(() => {
			const key = this._planKey();

			untracked(() => {
				for (const text of [this.busy, this.problem, this.notice, this.removing, this.linking]) {
					text.set('');
				}

				this.drafts.set(null);
				this.pulls.set(null);
				this.planned.set(readPlan(key));
			});
		});
	}

	protected plan(): Promise<void> {
		return this._run('plan', async (stays) => {
			const key = this._planKey();
			const issue = this.issue();
			const prompt = planPrompt(issue);
			const session = await this._launcher.open(this.projectId(), this.projectId(), `Plan #${issue.number}`, prompt);
			const plan = { sessionId: session.sessionId, place: session.place, link: session.link };

			writePlan(key, plan);
			await this._launcher.begin(session, prompt);

			if (stays()) {
				this.planned.set(plan);
				await this._router.navigate(session.link);
			}
		});
	}

	protected readTasks(): Promise<void> {
		return this._run('read', async (stays) => {
			const session = this.planned()!;
			const plan = parsePlan(await this._launcher.answers(session.sessionId, session.place));

			if (!stays()) {
				return;
			}

			if (!plan) {
				this.notice.set('The session has no list of tasks yet. Wait for its answer, ask for the list again, or add the tasks by hand.');
				return;
			}

			this.drafts.set(plan.tasks);
			this.notice.set(plan.cut ? 'The plan was too long: some tasks or texts were cut. Check them before you save.' : 'Check the tasks and change what you like. Nothing is saved yet.');
		});
	}

	protected addDraft(): void {
		this.drafts.update((list) => [...(list ?? []), { title: '', text: '' }]);
	}

	protected removeDraft(draft: TaskDraft): void {
		this.drafts.update((list) => (list ?? []).filter((item) => item !== draft));
	}

	protected save(): Promise<void> {
		return this._run('save', async (stays) => {
			const drafts = (this.drafts() ?? []).filter((draft) => draft.title.trim() || draft.text.trim()).map(cleanDraft);

			if (!drafts.length || drafts.some((draft) => !draft)) {
				this.problem.set('Every task needs a title.');
				return;
			}

			if ((await this.store.add(drafts as TaskDraft[], !this.known())) && stays()) {
				writePlan(this._planKey(), null);
				this.planned.set(null);
				this.drafts.set(null);
				this.notice.set('');
			}
		});
	}

	/** Starts the task on exactly the chosen agent. Who does it is saved before the agent gets the work. */
	protected start(task: AgentTask): Promise<void> {
		return this._run(task.id, async (stays) => {
			const key = deliveryKey(this._planKey(), task.id);
			// The task stays the one of this issue, also when the person opens another issue meanwhile.
			const update = this.store.updateHere();
			const prompt = taskPrompt(this.issue(), task);
			const session = await this._launcher.open(this.projectId(), choiceKey(task), task.title, prompt);

			writePlan(key, { sessionId: session.sessionId, place: session.place, link: session.link });

			if (!(await update(task.id, { worker: session.worker, sessionId: session.sessionId, state: 'working' }))) {
				writePlan(key, null);
				return;
			}

			this._agents.forget(choiceKey(task));
			await this._begin(key, session, prompt, stays);
		});
	}

	/** The same session gets the text again: who does the task is saved already and stays. */
	protected resend(task: AgentTask): Promise<void> {
		return this._run(task.id, (stays) => this._begin(deliveryKey(this._planKey(), task.id), this.unsent().get(task.id)!, taskPrompt(this.issue(), task), stays));
	}

	private async _begin(key: string, session: PlanSession, prompt: string, stays: () => boolean): Promise<void> {
		try {
			await this._launcher.begin(session, prompt, (commandId) => writePlan(key, { sessionId: session.sessionId, place: session.place, link: session.link, commandId }));
			writePlan(key, null);
		} finally {
			this._delivered.update((count) => count + 1);
		}

		if (stays()) {
			await this._router.navigate(session.link);
		}
	}

	protected async setState(task: AgentTask, state: TaskState): Promise<void> {
		await this.store.update(task.id, { state });
	}

	protected async remove(task: AgentTask): Promise<void> {
		if (this.removing() !== task.id) {
			this.removing.set(task.id);
			return;
		}

		this.removing.set('');

		if (await this.store.remove(task.id)) {
			this._agents.forget(choiceKey(task));
			writePlan(deliveryKey(this._planKey(), task.id), null);
		}
	}

	protected async choosePull(task: AgentTask): Promise<void> {
		this.linking.set(task.id);
		this.problem.set('');
		this.pulls.set(null);

		const { items, failed } = await openPullRequests(this._repositories.list(this.projectId()));

		if (this.linking() !== task.id) {
			return;
		}

		this.pulls.set(items);

		if (failed.length) {
			// With nothing to choose from the button comes back, to try again.
			if (!items.length) {
				this.linking.set('');
			}

			this.problem.set('Some repositories could not be checked. Try again later.');
		}
	}

	protected async link(task: AgentTask, pullUrl: string): Promise<void> {
		this.linking.set('');
		await this.store.update(task.id, { pullUrl, ...(pullUrl && task.state === 'working' ? { state: 'review' as const } : {}) });
	}

	protected pullLink(url: string): string[] | null {
		const [, owner, name, number] = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)$/.exec(url) ?? [];

		return number ? ['/project', this.projectId(), 'pull', owner, name, number] : null;
	}

	/** Where the task's session is for this person; null when its agent is not one of theirs. */
	protected sessionLink(task: AgentTask, worker: Worker): string[] | null {
		if (!task.sessionId) {
			return null;
		}

		if (this._choice.options().some((option) => this._workers.option(option).id === worker.id)) {
			return ['/project', this.projectId(), 'session', task.sessionId];
		}

		const agent = this._remote
			.machines()
			.flatMap((machine) => machine.agents)
			.find((item) => this._workers.remote(item.id)?.id === worker.id);

		return agent ? ['/project', this.projectId(), 'remote', agent.id, task.sessionId] : null;
	}

	/** Runs one thing at a time. `stays` is false when the person has left this issue meanwhile. */
	private async _run(what: string, action: (stays: () => boolean) => Promise<void>): Promise<void> {
		if (this.busy()) {
			return;
		}

		const key = this._planKey();
		const stays = () => !this._destroy.destroyed && this._planKey() === key;

		this.busy.set(what);
		this.problem.set('');
		this.notice.set('');

		try {
			await action(stays);
		} catch (error) {
			console.error(error);

			if (stays()) {
				this.problem.set(agentError(error));
			}
		} finally {
			if (stays()) {
				this.busy.set('');
			}
		}
	}
}
