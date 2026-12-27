import { isPlatformBrowser } from '@angular/common';
import { computed, effect, inject, PLATFORM_ID, Service, signal } from '@angular/core';
import type { ModelList } from '@wawjs/ai-client';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { environment } from '../../../environments/environment';
import { DeviceService } from '../device/device.service';
import { HostService } from '../host/host.service';
import { pickModel, readChoices, type ModelChoices } from './choice.utils';
import { agentError } from '../../shared/agent-error/agent-error';

/** An agent the settings can switch to without asking for a token. */
export interface AgentOption {
	url: string;
	token: string;
	label: string;
	/** Installed and run by this desktop app. */
	local: boolean;
}

/**
 * The agent and the model chosen in settings. The agent is the connection of AiAgentStore; the model
 * is remembered per agent address on this device and new sessions run on it (empty: the agent's
 * default). The models come from the agent (GET /v1/models).
 */
@Service()
export class ChoiceService {
	private readonly _agent = inject(AiAgentStore);
	private readonly _host = inject(HostService);
	private readonly _device = inject(DeviceService);
	private readonly _isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
	private readonly _key = `${environment.appId}.models`;
	private readonly _choices = signal<ModelChoices>(this._isBrowser ? readChoices(this._key) : {});

	/** The connected agent's models; null while loading or not connected. */
	readonly models = signal<ModelList | null>(null);
	readonly modelsError = signal<string | null>(null);

	/** The model new sessions run on; '' for the agent's default. */
	readonly model = computed(() => {
		const url = this._agent.connection()?.url;
		return url ? pickModel(this._choices()[url], this.models()) : '';
	});

	/** Agents of this desktop app that run now, the Codex, Claude and Grok accounts of this computer, then the current connection when it is another one. */
	readonly options = computed<AgentOption[]>(() => {
		const local = (this._host.agents() ?? [])
			.filter((agent) => agent.running)
			.map((agent) => ({
				url: agent.url,
				token: agent.token,
				label: agent.title,
				local: true,
			}));
		for (const { url, token, title } of [...this._device.ready(), ...(this._device.state()?.agents ?? []).filter((agent) => agent.running)]) {
			local.push({ url, token, label: title, local: true });
		}
		const current = this._agent.connection();
		const info = this._agent.info();
		if (current && !local.some((option) => option.url === current.url)) {
			local.push({
				url: current.url,
				token: current.token,
				label: info?.agent.name ?? current.url,
				local: false,
			});
		}
		return local;
	});

	constructor() {
		if (!this._isBrowser) {
			return;
		}
		effect(() => {
			const client = this._agent.client();
			this.models.set(null);
			this.modelsError.set(null);
			if (client) {
				client.models().then(
					(list) => {
						if (this._agent.client() === client) {
							this.models.set(
								list ?? {
									schemaVersion: '0.2',
									provider: '',
									default: this._agent.info()?.model ?? '',
									models: [],
								},
							);
						}
					},
					(error: unknown) => this.modelsError.set(agentError(error)),
				);
			}
		});
	}

	/** Switches to another agent; throws the agent's error when it does not answer. */
	async useAgent(option: AgentOption): Promise<void> {
		await this._agent.connect({ url: option.url, token: option.token });
	}

	setModel(model: string): void {
		const url = this._agent.connection()?.url;
		if (!url) {
			return;
		}
		const next = { ...this._choices(), [url]: model };
		if (!model) {
			delete next[url];
		}
		this._choices.set(next);
		try {
			localStorage.setItem(this._key, JSON.stringify(next));
		} catch {
			// Storage can be blocked; the choice holds for this run.
		}
	}
}
