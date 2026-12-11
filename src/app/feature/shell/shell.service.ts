import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID, Service, signal } from '@angular/core';
import type { Project, SessionSummary } from '@wawjs/ai-client';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { environment } from '../../../environments/environment';

/** The state of the app shell: the mobile drawer, the details panel and the sidebar's session list. */
@Service()
export class ShellService {
	private readonly _agent = inject(AiAgentStore);
	private readonly _isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
	private readonly _panelKey = `${environment.appId}.panel`;

	/** The sidebar as a drawer on a narrow screen. */
	readonly drawer = signal(false);
	/** The details panel of a session; open by default only where there is room for it. */
	readonly panel = signal(this._initialPanel());
	readonly sessions = signal<SessionSummary[]>([]);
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
		const client = this._agent.client();

		if (!client) {
			this.sessions.set([]);
			this.projects.set([]);
			this.loaded.set(false);
			return;
		}

		try {
			const [sessions, projects] = await Promise.all([client.listSessions(), client.listProjects()]);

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
