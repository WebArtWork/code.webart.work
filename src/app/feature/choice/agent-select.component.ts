import { Component, computed, inject, input } from '@angular/core';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { ChoiceService } from './choice.service';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { RelayRemoteService } from '../relay/relay.remote.service';
import { ProjectAgentsService } from './project-agents.service';

/** Chooses the agent for a project's new sessions or for reviews. Not there while there is only one agent. */
@Component({
	selector: 'app-agent-select',
	imports: [TrPipe],
	template: `
		@if (choice.options().length + others().length > (current() ? 1 : 0)) {
			<select
				class="theme-focus min-h-11 max-w-44 rounded-[var(--radius)] border border-[var(--c-border)] bg-[var(--c-bg-primary)] px-2 text-sm text-[var(--c-text)]"
				[attr.aria-label]="label()"
				(change)="choose($any($event.target).value)"
			>
				@if (!current()) {
					<option value="" disabled selected>{{ 'Choose an agent' | tr }}</option>
				}
				@for (option of choice.options(); track option.url) {
					<option [value]="option.url" [selected]="option.url === current()">{{ option.label }}</option>
				}
				@for (option of others(); track option.id) {
					<option [value]="option.id" [selected]="option.id === current()">{{ option.label }}</option>
				}
			</select>
		}
	`,
})
export class AgentSelectComponent {
	/** A project's id, or REVIEWER. */
	readonly key = input.required<string>();
	readonly label = input.required<string>();
	/** Offers the agents of the account's other devices and the models shared with its organizations too. */
	readonly remote = input(false);
	protected readonly choice = inject(ChoiceService);
	protected readonly agents = inject(ProjectAgentsService);
	private readonly _agent = inject(AiAgentStore);
	private readonly _remote = inject(RelayRemoteService);
	protected readonly others = computed(() =>
		this.remote()
			? this._remote.all().flatMap((machine) =>
					machine.agents.filter((agent) => agent.online).map((agent) => ({ id: agent.id, label: `${machine.name}: ${agent.agentName}` })),
				)
			: [],
	);
	protected readonly current = computed(() => this.others().find((item) => item.id === this.agents.remote(this.key()))?.id ?? this.agents.agent(this.key())?.url ?? this._agent.connection()?.url);

	protected choose(value: string): void {
		if (this.others().some((item) => item.id === value)) {
			this.agents.chooseRemote(this.key(), value);
		} else {
			this.agents.choose(this.key(), value);
		}
	}
}
