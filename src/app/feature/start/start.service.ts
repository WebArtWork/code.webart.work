import { inject, Service } from '@angular/core';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { ChoiceService } from '../choice/choice.service';
import { HostService } from '../host/host.service';
import { DeviceService } from '../device/device.service';
import { ShellService } from '../shell/shell.service';
import { SETUP_AGENT } from '../setup/setup.model';
import { chatToOpen, retry } from './start.model';

const START_TRIES = 4;
const CONNECT_TRIES = 20;
const START_DELAY_MS = 1500;

/** Gets the desktop app from start to a chat: this computer's agent, connected, with a session open. */
@Service()
export class StartService {
	private readonly _agent = inject(AiAgentStore);
	private readonly _host = inject(HostService);
	private readonly _choice = inject(ChoiceService);
	private readonly _device = inject(DeviceService);
	private readonly _shell = inject(ShellService);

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

		// Not installed yet (first run): the setup card does that.
		if (!this._host.agents()?.some((item) => item.name === SETUP_AGENT)) {
			return false;
		}

		// The app may be starting the agent in the background already, so ask again instead of giving up.
		const agent = await retry(
			async () => {
				let found = this._host.agents()?.find((item) => item.name === SETUP_AGENT);

				if (found && !found.running) {
					await this._host.startAgent(SETUP_AGENT);
					found = this._host.agents()?.find((item) => item.name === SETUP_AGENT);
				}

				return found?.running ? found : null;
			},
			START_TRIES,
			START_DELAY_MS,
		);

		if (!agent) {
			return false;
		}

		// Running is not answering yet: the agent needs a moment before it takes the token.
		return Boolean(
			await retry(
				async () => {
					await this._choice.useAgent({ url: agent.url, token: agent.token, label: agent.title, local: true });

					return true;
				},
				CONNECT_TRIES,
				START_DELAY_MS,
			),
		);
	}

	/** Switches to the agent that has this session, when it is another one of this computer. */
	async openSession(sessionId: string): Promise<void> {
		if (this._shell.has(sessionId)) {
			return;
		}

		if (this._device.available) {
			// At start the accounts of this computer are not known yet.
			await this._device.find();
		}

		const find = () => this._shell.others().find((item) => item.session.id === sessionId);

		if (!find()) {
			await this._shell.refreshOthers();
		}

		const agent = find()?.agent;

		if (agent && agent.url !== this._agent.connection()?.url) {
			await this._choice.useAgent(agent);
		}
	}

	/** The path of the chat to open now, or null when the agent does not answer. */
	async chatPath(): Promise<string | null> {
		const client = this._agent.client();

		if (!client) {
			return null;
		}

		try {
			const model = this._choice.model();
			const choice = chatToOpen((await client.listSessions()).sessions, model || this._agent.info()?.model);

			if ('open' in choice) {
				return `/session/${choice.open}`;
			}

			const created = await client.createSession(model ? { model } : {});

			return `/session/${created.id}`;
		} catch {
			return null;
		}
	}
}
