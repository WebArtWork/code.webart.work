import { Component, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { ChoiceService } from '../../feature/choice/choice.service';
import { ProjectAgentsService } from '../../feature/choice/project-agents.service';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { ShellService } from '../../feature/shell/shell.service';
import { StartService } from '../../feature/start/start.service';
import { agentError } from '../../shared/agent-error/agent-error';
import { TrPipe } from '../../shared/translate/tr.pipe';

/**
 * A new session of a project, in its second column: created on the connected device and opened at once. Without a device,
 * the onboarding that leads to Settings, Devices, and back here.
 */
@Component({
	imports: [ButtonDirective, RouterLink, TrPipe],
	template: `
		<div class="app-page max-w-3xl">
			@if (noDevice()) {
				<div class="app-card p-8 text-center">
					<span class="material-symbols-outlined text-[40px] text-[var(--c-text-muted)]" aria-hidden="true">devices</span>
					<h1 class="mt-2 text-xl font-semibold text-[var(--c-text-strong)]">{{ 'Add a device to start a session' | tr }}</h1>
					<p class="mt-2 text-sm text-[var(--c-text)]">{{ 'The agent works on a device: your computer or a server where wawCode runs.' | tr }}</p>
					<a class="mt-4" wbutton icon="add" routerLink="/settings/devices" [queryParams]="{ next: here }">{{ 'Add a device' | tr }}</a>
				</div>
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
	protected readonly noDevice = signal(false);
	protected readonly error = signal('');

	constructor() {
		inject(DestroyRef).onDestroy(() => (this._left = true));
		void this._open();
	}

	private async _open(): Promise<void> {
		try {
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
