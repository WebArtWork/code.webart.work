import { Component, computed, inject, input } from '@angular/core';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { ChoiceService } from './choice.service';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { RelayRemoteService } from '../relay/relay.remote.service';
import { didWork } from '../tasks/authors';
import type { Worker } from '../tasks/worker';
import { WorkerService } from '../tasks/worker.service';
import { ProjectAgentsService } from './project-agents.service';

/** Chooses the agent for a project's new sessions or for reviews. Not there while there is only one agent. */
@Component({
	selector: 'app-agent-select',
	imports: [TrPipe],
	template: `
		@if (choice.options().length + others().length > (current() && !strict() ? 1 : 0)) {
			<select
				class="theme-focus min-h-11 max-w-44 rounded-[var(--radius)] border border-[var(--c-border)] bg-[var(--c-bg-primary)] px-2 text-sm text-[var(--c-text)]"
				[attr.aria-label]="label()"
				(change)="choose($any($event.target).value)"
			>
				@if (!current()) {
					<option value="" disabled selected>{{ 'Choose an agent' | tr }}</option>
				}
				@for (option of own(); track option.url) {
					<option [value]="option.url" [selected]="option.url === current()" [disabled]="option.author">{{ option.label }}{{ option.author ? ' (' + ('Did this work' | tr) + ')' : '' }}</option>
				}
				@for (option of others(); track option.id) {
					<option [value]="option.id" [selected]="option.id === current()" [disabled]="option.author">{{ option.label }}{{ option.author ? ' (' + ('Did this work' | tr) + ')' : '' }}{{ option.online ? '' : ' (' + ('Offline' | tr) + ')' }}</option>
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
	/** Offers the models that other members share, which have no files and no commands. */
	readonly shared = input(true);
	/** Shows the choice as it is: when the chosen agent is not there, no other one stands in for it. */
	readonly strict = input(false);
	/** Who did the work that is to be reviewed: they cannot be chosen. */
	readonly authors = input<readonly Worker[]>([]);
	protected readonly choice = inject(ChoiceService);
	protected readonly agents = inject(ProjectAgentsService);
	private readonly _agent = inject(AiAgentStore);
	private readonly _remote = inject(RelayRemoteService);
	private readonly _workers = inject(WorkerService);
	protected readonly own = computed(() => this.choice.options().map((option) => ({ ...option, author: didWork(this.authors(), this._workers.option(option)) })));
	protected readonly others = computed(() =>
		this.remote()
			? (this.shared() ? this._remote.all() : this._remote.machines()).flatMap((machine) =>
					machine.agents
						// The chosen one stays in sight while its device is off: the choice does not move to another agent.
						.filter((agent) => agent.online || agent.id === this.agents.remote(this.key()))
						.map((agent) => ({ id: agent.id, label: `${machine.name}: ${agent.agentName}`, online: agent.online, author: this._isAuthor(agent.id) })),
				)
			: [],
	);
	protected readonly current = computed(() => {
		const key = this.key();
		const found = this.others().find((item) => item.id === this.agents.remote(key))?.id ?? this.agents.agent(key)?.url;

		return found ?? (this.strict() && this.agents.chosen(key) ? undefined : this._agent.connection()?.url);
	});

	private _isAuthor(id: string): boolean {
		const worker = this.authors().length ? this._workers.remote(id) : null;

		return !!worker && didWork(this.authors(), worker);
	}

	protected choose(value: string): void {
		if (this.others().some((item) => item.id === value)) {
			this.agents.chooseRemote(this.key(), value);
		} else {
			this.agents.choose(this.key(), value);
		}
	}
}
