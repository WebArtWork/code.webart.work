import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AiAgentStore, AiProjectsComponent } from '@wawjs/ai-ngx';

/** The connected agent's projects and sessions; the agent keeps them, <ai-projects> shows them. */
@Component({
	imports: [AiProjectsComponent],
	template: `
		<div class="app-page max-w-4xl">
			@if (client(); as agentClient) {
				<ai-projects
					[client]="agentClient"
					[agentName]="agentName()"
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
	protected readonly agentName = computed(() => this._agent.info()?.agent.name ?? '');

	protected openSession(id: string): void {
		void this._router.navigate(['/session', id]);
	}
}
