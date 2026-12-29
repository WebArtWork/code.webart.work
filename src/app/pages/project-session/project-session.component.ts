import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { type AgentOption, ChoiceService } from '../../feature/choice/choice.service';
import { ProjectAgentsService } from '../../feature/choice/project-agents.service';
import { DeviceGuideComponent } from '../../feature/device/device-guide.component';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { RelayRemoteService } from '../../feature/relay/relay.remote.service';
import { agentLabel } from '../../feature/relay/model-label';
import { otherComputer } from '../../feature/relay/relay.model';
import { projectMachines, sessionHome } from '../../feature/relay/relay.shared';
import { ShellService } from '../../feature/shell/shell.service';
import { StartService } from '../../feature/start/start.service';
import { WorkerService } from '../../feature/tasks/worker.service';
import { agentError } from '../../shared/agent-error/agent-error';
import { TrPipe } from '../../shared/translate/tr.pipe';

interface Agent {
	id: string;
	name: string;
	online: boolean;
	/** Reached directly, on this computer; the others go through the account. */
	option?: AgentOption;
}

interface Group {
	id: string;
	name: string;
	online: boolean;
	agents: Agent[];
}

/**
 * A new session of a project, in its second column: the person picks the agent, then it is created and opened. Without any
 * agent, how to add a first device.
 */
@Component({
	imports: [ButtonDirective, DeviceGuideComponent, RouterLink, TrPipe],
	host: { class: 'block min-h-0 flex-1 overflow-y-auto' },
	template: `
		<div class="app-page max-w-3xl">
			@if (error()) {
				<p class="app-alert mb-4" role="alert">{{ error() | tr }}</p>
			}
			@if (starting()) {
				<p class="text-sm" role="status">{{ 'Starting' | tr }}</p>
			} @else if (groups().length) {
				<div class="app-card p-5 sm:p-6">
					<h1 class="text-xl font-semibold text-[var(--c-text-strong)]">{{ 'Which agent should work?' | tr }}</h1>
					@for (group of groups(); track group.id) {
						<h2 class="mt-4 text-sm font-semibold text-[var(--c-text-muted)]">{{ group.name | tr }}{{ group.online ? '' : ' (' + ('Offline' | tr) + ')' }}</h2>
						<ul class="mt-2 grid gap-2" role="list">
							@for (agent of group.agents; track agent.id) {
								<li>
									<button
										class="theme-interactive theme-focus flex min-h-11 w-full items-center gap-2 rounded-xl border border-[var(--c-border)] px-3 text-left text-sm font-medium disabled:opacity-50"
										[disabled]="!agent.online"
										(click)="start(agent)"
										type="button"
									>
										<span class="min-w-0 flex-1 truncate">{{ agent.name || ('Agent' | tr) }}</span>
										@if (agent.id === last()) {
											<span class="app-badge">{{ 'Last used' | tr }}</span>
										}
										<span class="material-symbols-outlined text-[20px]" aria-hidden="true">chat</span>
									</button>
								</li>
							}
						</ul>
					}
					@if (!anyOnline()) {
						<p class="mt-4 text-sm">{{ 'Turn one of them on. It shows up here by itself.' | tr }}</p>
						<a class="mt-4" wbutton type="secondary" [outlined]="true" routerLink="/devices">{{ 'Open devices' | tr }}</a>
					}
				</div>
			} @else if (loading()) {
				<p class="text-sm" role="status">{{ 'Loading…' | tr }}</p>
			} @else {
				<app-device-guide title="Add a device to start a session" [next]="here" />
			}
		</div>
	`,
})
export class ProjectSessionComponent {
	private readonly _router = inject(Router);
	private readonly _agent = inject(AiAgentStore);
	private readonly _choice = inject(ChoiceService);
	private readonly _agents = inject(ProjectAgentsService);
	private readonly _projects = inject(AccountProjectsService);
	private readonly _remote = inject(RelayRemoteService);
	private readonly _shell = inject(ShellService);
	private readonly _start = inject(StartService);
	private readonly _workers = inject(WorkerService);
	private readonly _id = inject(ActivatedRoute).snapshot.parent?.paramMap.get('id') ?? '';

	/** Set when the user has left: a start still waiting then does nothing more. */
	private _left = false;

	protected readonly here = `/project/${this._id}/session`;
	/** The agents of this computer first, then the devices this project can use; those that are off are there to see. */
	protected readonly groups = computed<Group[]>(() => {
		const project = this._projects.projects()?.find((item) => item.id === this._id);
		// The saved address stays an option when nothing answers there: then it is not offered.
		const direct = this._choice
			.options()
			.filter((option) => option.local || this._agent.connected())
			.map((option) => ({ id: option.url, name: this._workers.label(option), online: true, option }));
		const own = direct.filter((agent) => !otherComputer(agent.id));
		const connected = direct.filter((agent) => otherComputer(agent.id));
		const machines = project ? projectMachines(this._remote.all(), project.orgId) : [];

		return [
			...(own.length ? [{ id: 'here', name: 'This computer', online: true, agents: own }] : []),
			...(connected.length ? [{ id: 'connected', name: 'Connected agent', online: true, agents: connected }] : []),
			...machines.map(({ id, name, online, agents }) => ({ id, name, online, agents: agents.map((agent) => ({ id: agent.id, name: agentLabel(agent.agentName, agent.model), online: agent.online })) })),
		];
	});
	protected readonly anyOnline = computed(() => this.groups().some((group) => group.agents.some((agent) => agent.online)));
	/** The agent this project's last session was started on. */
	protected readonly last = computed(() => this._agents.remote(this._id) || this._agents.chosen(this._id));
	protected readonly loading = signal(true);
	protected readonly starting = signal(false);
	protected readonly error = signal('');

	constructor() {
		inject(DestroyRef).onDestroy(() => (this._left = true));
		void this._load();
	}

	/** Starts the session on the chosen agent, which is marked the next time. */
	protected async start(agent: Agent): Promise<void> {
		if (this.starting()) {
			return;
		}

		this.starting.set(true);
		this.error.set('');

		try {
			const path = agent.option ? await this._startHere(agent.option) : await this._startOn(agent.id);

			if (!this._left) {
				await this._router.navigate(['/project', this._id, ...path], { replaceUrl: true });
			}
		} catch (error) {
			console.error(error);
			this.error.set(agent.option ? agentError(error) : error instanceof Error ? error.message : 'Failed.');
		} finally {
			this.starting.set(false);
		}
	}

	private async _startOn(deviceId: string): Promise<string[]> {
		this._agents.chooseRemote(this._id, deviceId);

		const sessionId = await this._remote.createSession(deviceId);

		this._keep(sessionId);

		return ['remote', sessionHome(deviceId), sessionId];
	}

	private async _startHere(option: AgentOption): Promise<string[]> {
		this._agents.choose(this._id, option.url);

		if (option.url !== this._agent.connection()?.url) {
			await this._choice.useAgent(option);
		}

		const client = this._agent.client();

		if (!client) {
			throw new Error('The agent does not answer.');
		}

		const model = this._choice.model();
		const session = await client.createSession(model ? { model } : {});

		this._keep(session.id);
		void this._shell.refresh();

		return ['session', session.id];
	}

	/** Not awaited: offline, Firestore answers only when the connection is back. A failed save only logs. */
	private _keep(sessionId: string): void {
		void this._projects.addSession(this._id, sessionId).catch((error) => console.error(error));
	}

	/** Gets to know the agents of this computer and of the other devices; each shows up as soon as it is known. */
	private async _load(): Promise<void> {
		await Promise.all([this._start.connect().catch((error) => console.error(error)), this._agents.known(), this._remote.ready()]);
		this.loading.set(false);
	}
}
