import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AiAgentStore, AiProjectsComponent } from '@wawjs/ai-ngx';
import { ChoiceService } from '../../feature/choice/choice.service';

/**
 * The connected agent's projects and sessions; the agent keeps them, <ai-projects> shows them. New
 * sessions run on the model chosen in settings.
 */
@Component({
	imports: [AiProjectsComponent],
	template: `
		<div class="app-page max-w-4xl">
			@if (client(); as agentClient) {
				<ai-projects
					[client]="agentClient"
					[agentName]="agentName()"
					[model]="model()"
					sessionPath="/session/"
					(open)="openSession($event)"
				/>
			}
		</div>
	`,
})
export class ProjectsComponent {
	private readonly _router = inject(Router);
	private readonly _agent = inject(AiAgentStore);

	protected readonly client = this._agent.client;
	/** The model chosen in settings; new sessions run on it. */
	protected readonly model = inject(ChoiceService).model;
	protected readonly agentName = computed(() => this._agent.info()?.agent.name ?? '');

	protected openSession(id: string): void {
		void this._router.navigate(['/session', id]);
	}
}
