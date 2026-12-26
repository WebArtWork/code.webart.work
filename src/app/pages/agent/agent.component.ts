import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateDirective, TranslateService } from '@wawjs/ngx-translate';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { ChoiceService } from '../../feature/choice/choice.service';
import { formatSize } from '../../feature/choice/choice.utils';
import { HostService } from '../../feature/host/host.service';
import { agentError } from '../../shared/agent-error/agent-error';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** The Agent tab of Settings: the agent to work with, the model of new sessions and "forget token". */
@Component({
	imports: [RouterLink, ButtonDirective, TranslateDirective, TrPipe],
	templateUrl: './agent.component.html',
})
export class AgentComponent {
	private readonly _translate = inject(TranslateService);

	protected readonly agent = inject(AiAgentStore);
	protected readonly forgotten = signal(false);
	protected readonly choice = inject(ChoiceService);
	protected readonly host = inject(HostService);
	protected readonly switching = signal(false);
	protected readonly switchError = signal<string | null>(null);
	protected readonly size = formatSize;
	protected readonly localLabel = this._translate.translate('on this computer');
	protected readonly defaultLabel = this._translate.translate("Agent's default");
	/** The models besides the default, which the first option already names. */
	protected readonly otherModels = computed(() => {
		const list = this.choice.models();
		return list ? list.models.filter((model) => model.id !== list.default) : [];
	});

	constructor() {
		void this.host.start();
	}

	protected async useAgent(event: Event) {
		const url = (event.target as HTMLSelectElement).value;
		const option = this.choice.options().find((item) => item.url === url);
		if (!option) {
			return;
		}
		this.switching.set(true);
		this.switchError.set(null);
		try {
			await this.choice.useAgent(option);
		} catch (error) {
			this.switchError.set(agentError(error));
		} finally {
			this.switching.set(false);
		}
	}

	protected setModel(event: Event) {
		this.choice.setModel((event.target as HTMLSelectElement).value);
	}

	protected forget() {
		this.agent.forget();
		this.forgotten.set(true);
	}
}
