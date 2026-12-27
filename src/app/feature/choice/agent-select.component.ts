import { Component, computed, inject, input } from '@angular/core';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { ChoiceService } from './choice.service';
import { ProjectAgentsService } from './project-agents.service';

/** Chooses the agent for a project's new sessions or for reviews. Not there while there is only one agent. */
@Component({
	selector: 'app-agent-select',
	template: `
		@if (choice.options().length > 1) {
			<select
				class="theme-focus min-h-11 max-w-44 rounded-[var(--radius)] border border-[var(--c-border)] bg-[var(--c-bg-primary)] px-2 text-sm text-[var(--c-text)]"
				[attr.aria-label]="label()"
				(change)="agents.choose(key(), $any($event.target).value)"
			>
				@for (option of choice.options(); track option.url) {
					<option [value]="option.url" [selected]="option.url === current()">{{ option.label }}</option>
				}
			</select>
		}
	`,
})
export class AgentSelectComponent {
	/** A project's id, or REVIEWER. */
	readonly key = input.required<string>();
	readonly label = input.required<string>();
	protected readonly choice = inject(ChoiceService);
	protected readonly agents = inject(ProjectAgentsService);
	private readonly _agent = inject(AiAgentStore);
	protected readonly current = computed(() => this.agents.agent(this.key())?.url ?? this._agent.connection()?.url);
}
