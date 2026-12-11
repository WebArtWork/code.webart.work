import { inject, Service } from '@angular/core';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { ChoiceService } from '../choice/choice.service';
import { HostService } from '../host/host.service';
import { SETUP_AGENT } from '../setup/setup.model';
import { chatToOpen } from './start.model';

/** Gets the desktop app from start to a chat: this computer's agent, connected, with a session open. */
@Service()
export class StartService {
	private readonly _agent = inject(AiAgentStore);
	private readonly _host = inject(HostService);
	private readonly _choice = inject(ChoiceService);

	/**
	 * True when an agent is connected: the saved connection, or, in the desktop app, wawCode of this
	 * computer, started here when it is installed but off. False when there is none (not installed yet).
	 */
	async connect(): Promise<boolean> {
		if (this._agent.connected()) {
			return true;
		}

		if (await this._agent.resume().catch(() => false)) {
			return true;
		}

		if (!this._host.desktop) {
			return false;
		}

		await this._host.start();

		let agent = this._host.agents()?.find((item) => item.name === SETUP_AGENT);

		if (agent && !agent.running && (await this._host.startAgent(SETUP_AGENT))) {
			agent = this._host.agents()?.find((item) => item.name === SETUP_AGENT);
		}

		if (!agent?.running) {
			return false;
		}

		try {
			await this._choice.useAgent({ url: agent.url, token: agent.token, label: agent.title, local: true });
			return true;
		} catch {
			return false;
		}
	}

	/** The path of the chat to open now, or null when the agent does not answer. */
	async chatPath(): Promise<string | null> {
		const client = this._agent.client();

		if (!client) {
			return null;
		}

		try {
			const choice = chatToOpen((await client.listSessions()).sessions);

			if ('open' in choice) {
				return `/session/${choice.open}`;
			}

			const model = this._choice.model();
			const created = await client.createSession(model ? { model } : {});

			return `/session/${created.id}`;
		} catch {
			return null;
		}
	}
}
