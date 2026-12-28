import { computed, inject, Service } from '@angular/core';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { AccountProjectsService } from '../projects/account-projects.service';
import { cleanSessionName } from '../projects/account-projects.utils';
import { ShellService } from '../shell/shell.service';

/** A refusal comes sooner than this. */
const SAVE_WAIT_MS = 4000;

/**
 * The names people give sessions. A project keeps those of its sessions, so that they are the same on every device and
 * for every member; the connected agent gets the name too, as it may have the session outside any project.
 */
@Service()
export class SessionNamesService {
	private readonly _agent = inject(AiAgentStore);
	private readonly _projects = inject(AccountProjectsService);
	private readonly _shell = inject(ShellService);
	private readonly _names = computed(() => new Map((this._projects.projects() ?? []).flatMap((project) => Object.entries(project.sessionNames ?? {}))));

	/** The name a person gave; '' when the session still has the one its agent made. */
	name(sessionId: string): string {
		return this._names().get(sessionId) ?? '';
	}

	/** False for a session of no project that is not on the connected agent: there is nowhere to keep its name. */
	canRename(sessionId: string): boolean {
		return !!this._project(sessionId) || this._shell.has(sessionId);
	}

	async rename(sessionId: string, text: string): Promise<void> {
		const name = cleanSessionName(text);
		const project = this._project(sessionId);

		if (!name) {
			return;
		}

		// Both at once: an agent of this computer answers without the internet. Firestore answers only when the connection
		// is back; until then it shows the name here and keeps it to send, so a longer wait tells nothing.
		await Promise.all([
			project ? Promise.race([this._projects.nameSession(project, sessionId, name), new Promise<void>((done) => setTimeout(done, SAVE_WAIT_MS))]) : undefined,
			this._shell.has(sessionId) ? this._nameOnAgent(sessionId, name) : undefined,
		]);
	}

	private async _nameOnAgent(sessionId: string, title: string): Promise<void> {
		await this._agent.client()?.updateSession(sessionId, { title });
		await this._shell.refresh();
	}

	private _project(sessionId: string) {
		return this._projects.projects()?.find((item) => item.sessionIds.includes(sessionId));
	}
}
