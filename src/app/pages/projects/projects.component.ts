import { Component, computed, DestroyRef, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AiAgentStore, AiProjectsComponent } from '@wawjs/ai-ngx';
import { ChoiceService } from '../../feature/choice/choice.service';
import { ShellService } from '../../feature/shell/shell.service';
import { StartService } from '../../feature/start/start.service';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** The agent needs a moment to save a change before the list is read again. */
const REFRESH_DELAY_MS = 800;

/**
 * The connected agent's projects and sessions; the agent keeps them, <ai-projects> shows them. New
 * sessions run on the model chosen in settings.
 */
@Component({
	imports: [AiProjectsComponent, RouterLink, TrPipe],
	template: `
		<div class="app-page max-w-3xl">
			@if (client(); as agentClient) {
				<ai-projects
					[client]="agentClient"
					[agentName]="agentName()"
					[model]="model()"
					sessionPath="/session/"
					(open)="openSession($event)"
					(click)="refreshSidebar()"
					(change)="refreshSidebar()"
					(submit)="refreshSidebar()"
				/>
			} @else {
				<h1 class="text-3xl font-semibold tracking-[-0.03em] text-[var(--c-text-strong)]">{{ 'Projects' | tr }}</h1>
				<p class="mt-4 text-[var(--c-text)]">{{ 'No agent is connected.' | tr }}</p>
				<a class="theme-focus mt-2 inline-flex min-h-11 items-center underline" routerLink="/settings/devices">{{ 'Connect an agent' | tr }}</a>
			}
		</div>
	`,
})
export class ProjectsComponent {
	private readonly _router = inject(Router);
	private readonly _agent = inject(AiAgentStore);
	private readonly _shell = inject(ShellService);
	private _refresh?: ReturnType<typeof setTimeout>;

	protected readonly client = this._agent.client;
	/** The model chosen in settings; new sessions run on it. */
	protected readonly model = inject(ChoiceService).model;
	protected readonly agentName = computed(() => this._agent.info()?.agent.name ?? '');

	constructor() {
		// The desktop app connects to the wawCode of this computer by itself.
		void inject(StartService).connect();
		inject(DestroyRef).onDestroy(() => clearTimeout(this._refresh));
	}

	/** <ai-projects> does not tell what changed, so after any action in it the sidebar reads the list again. */
	protected refreshSidebar(): void {
		clearTimeout(this._refresh);
		this._refresh = setTimeout(() => void this._shell.refresh(), REFRESH_DELAY_MS);
	}

	protected openSession(id: string): void {
		void this._router.navigate(['/session', id]);
	}
}
