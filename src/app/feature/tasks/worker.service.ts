import { inject, Service } from '@angular/core';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { ChoiceService } from '../choice/choice.service';
import { ProjectAgentsService } from '../choice/project-agents.service';
import { DeviceService } from '../device/device.service';
import { agentLabel } from '../relay/model-label';
import { RelayHostService } from '../relay/relay.host.service';
import { otherComputer } from '../relay/relay.model';
import { RelayRemoteService } from '../relay/relay.remote.service';
import { placeOfDirect, placeOfRemote, workerOf, type Worker } from './worker';

/** Which LLM on which device an agent is, for the ways this app reaches it. */
@Service()
export class WorkerService {
	private readonly _agent = inject(AiAgentStore);
	private readonly _agents = inject(ProjectAgentsService);
	private readonly _choice = inject(ChoiceService);
	private readonly _device = inject(DeviceService);
	private readonly _host = inject(RelayHostService);
	private readonly _remote = inject(RelayRemoteService);

	/** An agent with an address; `name` is what it calls itself. */
	direct(url: string, name: string, model?: string): Worker {
		const state = this._device.state();

		return workerOf(
			placeOfDirect({
				url,
				name,
				model,
				device: state && { id: state.id, name: state.name, agents: [...state.accounts, ...state.agents] },
				app: { id: otherComputer(url) || this._host.deviceId(), name: this._host.deviceName() },
			}),
		);
	}

	/** An agent of another device or a shared model; null when it is not known. */
	remote(id: string): Worker | null {
		const agent = this._remote.agent(id);

		return agent ? workerOf(placeOfRemote(agent)) : null;
	}

	/** The agent that a remembered choice means now; null when it is not there or nothing is connected. */
	chosen(key: string): Worker | null {
		const remote = this._agents.remote(key);

		if (remote) {
			return this.remote(remote);
		}

		const url = this._agents.chosen(key) || this._agent.connection()?.url;
		const option = this._choice.options().find((item) => item.url === url);

		return option ? this.option(option) : null;
	}

	/** One of the agents to choose from, whose own name is only known for the connected one. */
	option({ url, label }: { url: string; label: string }): Worker {
		const info = this._agent.connection()?.url === url ? this._agent.info() : null;

		return this.direct(url, info?.agent.name ?? label, info?.model);
	}

	/** One of the agents to choose from with its model, which an agent that is not connected tells through the account. */
	label(option: { url: string; label: string }): string {
		const worker = this.option(option);
		const same = worker.model ? null : (this._remote.devices() ?? []).find((item) => workerOf(placeOfRemote(item)).id === worker.id);

		return agentLabel(option.label, worker.model || same?.model);
	}
}
