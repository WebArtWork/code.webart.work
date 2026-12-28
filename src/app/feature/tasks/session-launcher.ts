import { inject, Service } from '@angular/core';
import { AgentClient, type Session } from '@wawjs/ai-client';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { ChoiceService } from '../choice/choice.service';
import { ProjectAgentsService } from '../choice/project-agents.service';
import { AccountProjectsService } from '../projects/account-projects.service';
import { MessageRefused, messageTaken } from '../relay/relay.answer';
import { MAX_PROMPT, transcriptFromLog } from '../relay/relay.model';
import { RelayRemoteService } from '../relay/relay.remote.service';
import { sessionHome } from '../relay/relay.shared';
import { StartService } from '../start/start.service';
import { FirstMessageService } from './first-message.service';
import type { PlanSession } from './plan-memory';
import type { Worker } from './worker';
import { WorkerService } from './worker.service';

/** A session that is ready to work and has not been asked anything yet. */
export interface Launched {
	sessionId: string;
	/** The address of its agent, or `relay:` and the id of the other device. */
	place: string;
	worker: Worker;
	link: string[];
}

const RELAY = 'relay:';

/** Errors with these texts are for the person. */
const OFFLINE = 'The device of the chosen agent is offline. Turn it on, or choose another agent.';
const NOT_RUNNING = 'The chosen agent does not run. Start it, or choose another agent.';
const NO_AGENT = 'No agent is connected. Choose one, or add a device.';

/** Opens a project's session with a first prompt, on exactly the agent that was chosen and never on another one. */
@Service()
export class SessionLauncher {
	private readonly _agent = inject(AiAgentStore);
	private readonly _agents = inject(ProjectAgentsService);
	private readonly _choice = inject(ChoiceService);
	private readonly _first = inject(FirstMessageService);
	private readonly _projects = inject(AccountProjectsService);
	private readonly _remote = inject(RelayRemoteService);
	private readonly _start = inject(StartService);
	private readonly _workers = inject(WorkerService);

	/** The prompt is only checked here; `begin` sends it. `key` is the choice to use: a project's id or a task's. */
	async open(projectId: string, key: string, title: string, prompt: string): Promise<Launched> {
		const remote = this._agents.remote(key);
		const launched = await (remote ? this._onDevice(projectId, remote, prompt) : this._here(projectId, key, title));

		void this._projects.addSession(projectId, launched.sessionId).catch((error) => console.error(error));

		return launched;
	}

	/**
	 * Sends the prompt to a session that waits for it. On this computer the chat sends it when it opens; on another
	 * device this ends when the agent has taken it. `sent` gets the message's id: with it a repeat does not send
	 * the text again while the first one still waits.
	 */
	async begin({ sessionId, place, commandId }: Pick<PlanSession, 'sessionId' | 'place' | 'commandId'>, prompt: string, sent?: (commandId: string) => void): Promise<void> {
		if (!place.startsWith(RELAY)) {
			this._first.hold(sessionId, prompt);
			return;
		}

		const deviceId = place.slice(RELAY.length);

		await this._remote.ready(deviceId);

		if (!this._remote.agent(deviceId)?.online) {
			throw new Error(OFFLINE);
		}

		if (commandId) {
			try {
				return await messageTaken(this._remote.store(), deviceId, sessionId, commandId);
			} catch (error) {
				if (!(error instanceof MessageRefused)) {
					throw error;
				}
			}
		}

		const id = await this._remote.store().sendCommand(deviceId, { type: 'message', sessionId, text: prompt });

		sent?.(id);
		await messageTaken(this._remote.store(), deviceId, sessionId, id);
	}

	/** Everything the agent has said in a session. */
	async answers(sessionId: string, place: string): Promise<string> {
		if (place.startsWith(RELAY)) {
			const deviceId = place.slice(RELAY.length);

			await this._remote.ready(deviceId);

			return this._logged(deviceId, sessionId);
		}

		await this._agents.known();

		const option = this._choice.options().find((item) => item.url === place);

		if (!option) {
			throw new Error(NOT_RUNNING);
		}

		return said(await new AgentClient(option).getSession(sessionId));
	}

	private async _here(projectId: string, key: string, title: string): Promise<Launched> {
		const connected = await this._start.connect();

		// Without a choice too: which computer and account the connected agent is.
		await this._agents.known();
		const chosen = this._agents.chosen(key);
		const option = await this._agents.find(key);

		if (chosen && !option) {
			throw new Error(NOT_RUNNING);
		}

		if (option && option.url !== this._agent.connection()?.url) {
			await this._choice.useAgent(option);
		}

		const client = connected || option ? this._agent.client() : null;
		const url = this._agent.connection()?.url;
		// Read with the client: another agent may be connected while the session is made.
		const info = this._agent.info();

		if (!client || !url) {
			throw new Error(NO_AGENT);
		}

		const model = this._choice.model();
		const session = await client.createSession(model ? { model } : {});

		await client.updateSession(session.id, { title }).catch(() => undefined);

		return {
			sessionId: session.id,
			place: url,
			// A session on the agent's default may only say "auto"; the agent knows what that is.
			worker: this._workers.direct(url, info?.agent.name ?? '', session.model === 'auto' || session.model === 'default' ? info?.model : session.model),
			link: ['/project', projectId, 'session', session.id],
		};
	}

	private async _onDevice(projectId: string, deviceId: string, prompt: string): Promise<Launched> {
		await this._remote.ready(deviceId);

		const agent = this._remote.agent(deviceId);
		const worker = this._workers.remote(deviceId);

		if (!agent?.online || !worker) {
			throw new Error(OFFLINE);
		}

		if (prompt.length > (agent.maxPrompt ?? MAX_PROMPT)) {
			throw new Error('This text is too long for the chosen agent.');
		}

		const sessionId = await this._remote.createSession(deviceId);

		return {
			sessionId,
			place: RELAY + deviceId,
			worker,
			link: ['/project', projectId, 'remote', sessionHome(deviceId), sessionId],
		};
	}

	private _logged(deviceId: string, sessionId: string): Promise<string> {
		return new Promise((resolve, reject) => {
			let stop: (() => void) | undefined;
			let over = false;
			const end = () => {
				over = true;
				stop?.();
			};

			this._remote
				.store()
				.watchLog(
					deviceId,
					sessionId,
					(entries) => {
						if (!over) {
							end();
							resolve(
								transcriptFromLog(entries)
									.items.map((item) => (item.kind === 'text' ? item.text : ''))
									.join('\n'),
							);
						}
					},
					(error) => {
						end();
						reject(error);
					},
				)
				.then((unsubscribe) => (over ? unsubscribe() : (stop = unsubscribe)), reject);
		});
	}
}

const said = (session: Session) =>
	session.messages
		.filter((message) => message.role === 'assistant')
		.flatMap((message) => message.content.map((part) => (part.type === 'text' ? part.text : '')))
		.join('\n');
