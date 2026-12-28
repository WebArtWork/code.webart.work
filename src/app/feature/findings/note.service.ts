import { inject, Service } from '@angular/core';
import { AgentClient } from '@wawjs/ai-client';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { ChoiceService } from '../choice/choice.service';
import { RelayRemoteService } from '../relay/relay.remote.service';
import { trustedMachines } from '../relay/relay.shared';
import { runRelayReview } from '../review/relay-review';
import { runReview } from '../review/review.model';
import type { WrongFinding } from './finding.model';
import { notePrompt, parseNote } from './note.model';

/** Asks a version of waw LLM Qwen for a note about its own mistakes. */
@Service()
export class NoteService {
	private readonly _agent = inject(AiAgentStore);
	private readonly _choice = inject(ChoiceService);
	private readonly _remote = inject(RelayRemoteService);

	/**
	 * The note, or an error with a text for the person. No other model ever answers for this one, and the findings of an
	 * organization's project (`orgId`) never go to another organization.
	 */
	async draft(model: string, marks: readonly WrongFinding[], orgId: string): Promise<string> {
		const prompt = notePrompt(model, marks);
		const note = parseNote((await this._here(model, prompt)) ?? (await this._elsewhere(model, prompt, orgId)));

		if (!note) {
			throw new Error('The model gave no note. Try again, or write it yourself.');
		}

		return note;
	}

	/** On an agent of this computer; null when none of them has the version. */
	private async _here(model: string, prompt: string): Promise<string | null> {
		for (const option of this._choice.options()) {
			const client = option.url === this._agent.connection()?.url ? this._agent.client() : new AgentClient(option);
			const list = await client?.models().catch(() => null);

			if (!client || !list?.models.some((item) => item.id === model)) {
				continue;
			}

			const session = await client.createSession({ model });

			try {
				// An agent may keep its own model: its answer would be the words of another LLM.
				if (session.model === model) {
					return await runReview(client, session.id, prompt);
				}
			} finally {
				await client.deleteSession(session.id).catch(() => undefined);
			}
		}

		return null;
	}

	/** On another device that runs exactly this version. */
	private async _elsewhere(model: string, prompt: string, orgId: string): Promise<string> {
		await this._remote.ready();

		const agent = trustedMachines(this._remote.all(), orgId)
			.flatMap((machine) => machine.agents)
			.find((item) => item.online && item.maxPrompt && (item.model === model || item.agentName === model));

		if (!agent) {
			throw new Error('No device with this version is online. Start one, or write the note yourself.');
		}

		if (prompt.length > (agent.maxPrompt ?? 0)) {
			throw new Error('These findings are too long together. Select fewer.');
		}

		return runRelayReview(this._remote.store(), agent.id, await this._remote.createSession(agent.id), prompt);
	}
}
