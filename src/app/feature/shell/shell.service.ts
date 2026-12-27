import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID, Service, signal } from '@angular/core';
import { AgentClient, type Project, type SessionSummary } from '@wawjs/ai-client';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { environment } from '../../../environments/environment';
import { ChoiceService, type AgentOption } from '../choice/choice.service';


/** A session of an agent that is not the connected one. */
export interface OtherSession {
	session: SessionSummary;
	agent: AgentOption;
}

/** The state of the app shell: the mobile drawer, the details panel and the session lists. */
@Service()
export class ShellService {
	private readonly _choice = inject(ChoiceService);
	/** The address of the agent that `sessions` came from. */
	private _listed?: string;
	private readonly _agent = inject(AiAgentStore);
	private readonly _isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
	private readonly _panelKey = `${environment.appId}.panel`;

	/** The sidebar as a drawer on a narrow screen. */
	readonly drawer = signal(false);
	/** The details panel of a session; open by default only where there is room for it. */
	readonly panel = signal(this._initialPanel());
	readonly sessions = signal<SessionSummary[]>([]);
	/** Sessions of the other agents of this computer, which a project may have too. */
	readonly others = signal<OtherSession[]>([]);
	readonly projects = signal<Project[]>([]);
	readonly loaded = signal(false);

	toggleDrawer(open = !this.drawer()): void {
		this.drawer.set(open);
	}

	togglePanel(): void {
		const open = !this.panel();

		this.panel.set(open);
		this._write(open ? '1' : '0');
	}

	/** Reads the agent's sessions and projects again; the list keeps what it had when the agent does not answer. */
	async refresh(): Promise<void> {
		await Promise.all([this._refreshConnected(), this.refreshOthers()]);
	}

	/** True when the connected agent has this session. Right after a switch the list may still be the earlier agent's. */
	has(sessionId: string): boolean {
		return this._listed === this._agent.connection()?.url && this.sessions().some((item) => item.id === sessionId);
	}

	async refreshOthers(): Promise<void> {
		const connected = this._agent.connection()?.url;
		const lists = await Promise.all(
			this._choice
				.options()
				.filter((agent) => agent.local && agent.url !== connected)
				.map(async (agent) => {
					try {
						const { sessions } = await new AgentClient(agent).listSessions(AbortSignal.timeout(5000));

						return sessions.map((session) => ({ session, agent }));
					} catch {
						// It keeps what it had: the agent may be busy or restarting.
						return this.others().filter((item) => item.agent.url === agent.url);
					}
				}),
		);

		this.others.set(lists.flat());
	}

	private async _refreshConnected(): Promise<void> {
		const client = this._agent.client();
		const url = this._agent.connection()?.url;

		if (!client) {
			this.sessions.set([]);
			this.projects.set([]);
			this.loaded.set(false);
			return;
		}

		try {
			const [sessions, projects] = await Promise.all([client.listSessions(), client.listProjects()]);

			if (client !== this._agent.client()) {
				// Another agent was connected meanwhile: this is not its list.
				return;
			}

			this._listed = url;
			this.sessions.set(sessions.sessions);
			this.projects.set(projects.projects);
			this.loaded.set(true);
		} catch {
			// The agent may be starting or off; the next refresh tries again.
		}
	}

	private _initialPanel(): boolean {
		if (!this._isBrowser) {
			return false;
		}

		try {
			const saved = localStorage.getItem(this._panelKey);

			if (saved === '0' || saved === '1') {
				return saved === '1';
			}
		} catch {
			// Private mode: use the screen size.
		}

		return window.innerWidth >= 1280;
	}

	private _write(value: string): void {
		try {
			localStorage.setItem(this._panelKey, value);
		} catch {
			// Private mode: the choice lasts until the page closes.
		}
	}
}
