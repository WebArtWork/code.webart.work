import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { ChoiceService } from '../../feature/choice/choice.service';
import { ProjectAgentsService } from '../../feature/choice/project-agents.service';
import { DeviceGuideComponent } from '../../feature/device/device-guide.component';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { RelayRemoteService } from '../../feature/relay/relay.remote.service';
import { sessionHome } from '../../feature/relay/relay.shared';
import { ShellService } from '../../feature/shell/shell.service';
import { StartService } from '../../feature/start/start.service';
import { agentError } from '../../shared/agent-error/agent-error';
import { TrPipe } from '../../shared/translate/tr.pipe';

/**
 * A new session of a project, in its second column: created on the chosen or connected agent and opened at once. Without one,
 * the agents of the account's other devices and the models shared with its organizations to choose from, or how to add a first device.
 */
@Component({
	imports: [ButtonDirective, DeviceGuideComponent, RouterLink, TrPipe],
	host: { class: 'block min-h-0 flex-1 overflow-y-auto' },
	template: `
		<div class="app-page max-w-3xl">
			@if (away()) {
				<div class="app-card mb-4 p-5 sm:p-6" role="status">
					<h1 class="text-xl font-semibold text-[var(--c-text-strong)]">{{ 'The agent of this project is offline' | tr }}</h1>
					<p class="mt-2 text-sm">{{ 'Turn its device on, or choose another agent.' | tr }}</p>
					@if (connected()) {
						<button class="mt-4" wbutton type="secondary" [outlined]="true" (wClick)="startConnected()">{{ 'Use the connected agent' | tr }}</button>
					}
				</div>
			}
			@if (noDevice()) {
				@if (online().length) {
					<div class="app-card p-5 sm:p-6">
						<h1 class="text-xl font-semibold text-[var(--c-text-strong)]">{{ 'Which agent should work?' | tr }}</h1>
						<p class="mt-2 text-sm">{{ 'The project remembers it. You can change it beside Sessions.' | tr }}</p>
						@for (machine of online(); track machine.id) {
							<h2 class="mt-4 text-sm font-semibold text-[var(--c-text-muted)]">{{ machine.name }}</h2>
							<ul class="mt-2 grid gap-2" role="list">
								@for (agent of machine.agents; track agent.id) {
									<li>
										<button class="theme-interactive theme-focus flex min-h-11 w-full items-center gap-2 rounded-xl border border-[var(--c-border)] px-3 text-left text-sm font-medium" (click)="startOn(agent.id)" type="button">
											<span class="min-w-0 flex-1 truncate">{{ agent.agentName || ('Agent' | tr) }}</span>
											<span class="material-symbols-outlined text-[20px]" aria-hidden="true">chat</span>
										</button>
									</li>
								}
							</ul>
						}
					</div>
				} @else if (remote.all().length) {
					<div class="app-card p-5 sm:p-6">
						<h1 class="text-xl font-semibold text-[var(--c-text-strong)]">{{ 'Your devices are offline' | tr }}</h1>
						<p class="mt-2 text-sm">{{ 'Turn one of them on. It shows up here by itself.' | tr }}</p>
						<ul class="mt-3 grid gap-1 text-sm" role="list">
							@for (machine of remote.all(); track machine.id) {
								<li>{{ machine.name }}</li>
							}
						</ul>
						<a class="mt-4" wbutton type="secondary" [outlined]="true" routerLink="/devices">{{ 'Open devices' | tr }}</a>
					</div>
				} @else if (!away()) {
					<app-device-guide title="Add a device to start a session" [next]="here" />
				}
			} @else if (error()) {
				<p class="app-alert" role="alert">{{ error() | tr }}</p>
			} @else {
				<p class="text-sm">{{ 'Starting' | tr }}</p>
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
	private readonly _shell = inject(ShellService);
	private readonly _start = inject(StartService);
	private readonly _id = inject(ActivatedRoute).snapshot.parent?.paramMap.get('id') ?? '';

	/** Set when the user has left: a start still waiting then does nothing more. */
	private _left = false;

	protected readonly here = `/project/${this._id}/session`;
	protected readonly remote = inject(RelayRemoteService);
	/** Devices that can take a session now, with only the agents that are there. */
	protected readonly online = computed(() =>
		this.remote
			.all()
			.filter((machine) => machine.online)
			.map((machine) => ({ ...machine, agents: machine.agents.filter((agent) => agent.online) })),
	);
	protected readonly noDevice = signal(false);
	/** The project's agent is on another device that is not there now: nothing else is used without asking. */
	protected readonly away = signal(false);
	protected readonly connected = computed(() => !!this._agent.connection());
	protected readonly error = signal('');

	constructor() {
		inject(DestroyRef).onDestroy(() => (this._left = true));
		void this._open();
	}

	/** Starts the session on an agent of another device, and keeps that agent for the project. */
	protected async startOn(deviceId: string): Promise<void> {
		this.noDevice.set(false);
		this.away.set(false);
		this.error.set('');
		this._agents.chooseRemote(this._id, deviceId);

		try {
			const sessionId = await this.remote.createSession(deviceId);

			void this._projects.addSession(this._id, sessionId).catch((error) => console.error(error));

			if (!this._left) {
				await this._router.navigate(['/project', this._id, 'remote', sessionHome(deviceId), sessionId], { replaceUrl: true });
			}
		} catch (error) {
			console.error(error);
			this.error.set(error instanceof Error ? error.message : 'Failed.');
		}
	}

	/** Gives up the agent that is offline: the project works with the connected one from now on. */
	protected async startConnected(): Promise<void> {
		this.noDevice.set(false);
		this.away.set(false);
		this._agents.choose(this._id, '');
		await this._open();
	}

	private async _open(): Promise<void> {
		try {
			const chosenDevice = this._agents.remote(this._id);

			if (chosenDevice) {
				await this.remote.ready(chosenDevice);

				if (this._left) {
					return;
				}

				if (this.online().some((machine) => machine.agents.some((agent) => agent.id === chosenDevice))) {
					await this.startOn(chosenDevice);
					return;
				}

				this.away.set(true);
				this.noDevice.set(true);
				return;
			}

			const connected = await this._start.connect();
			// The agent chosen for this project, when it is another one.
			const chosen = await this._agents.find(this._id);

			if (chosen && chosen.url !== this._agent.connection()?.url) {
				await this._choice.useAgent(chosen);
			}

			const client = connected || chosen ? this._agent.client() : null;

			if (this._left) {
				return;
			}

			if (!client) {
				await this.remote.ready();
				this.noDevice.set(true);
				return;
			}

			const model = this._choice.model();
			const session = await client.createSession(model ? { model } : {});

			// Not awaited: offline, Firestore answers only when the connection is back. A failed save only logs.
			void this._projects.addSession(this._id, session.id).catch((error) => console.error(error));
			void this._shell.refresh();

			if (this._left) {
				return;
			}

			await this._router.navigate(['/project', this._id, 'session', session.id], { replaceUrl: true });
		} catch (error) {
			this.error.set(agentError(error));
		}
	}
}
