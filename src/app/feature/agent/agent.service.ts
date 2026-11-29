import { computed, inject, Service, signal } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import type { AgentInfo } from '@wawjs/ai-api-schema';
import { environment } from '../../../environments/environment';
import { AgentClient, type Connection } from './agent-client';

const STORAGE_KEY = `${environment.appId}.connection`;

function _load(): Connection | null {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);

		if (!raw) {
			return null;
		}

		const value = JSON.parse(raw) as Partial<Connection>;

		return typeof value.url === 'string' && typeof value.token === 'string'
			? { url: value.url, token: value.token }
			: null;
	} catch {
		return null;
	}
}

function _save(connection: Connection | null): void {
	try {
		if (connection) {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(connection));
		} else {
			localStorage.removeItem(STORAGE_KEY);
		}
	} catch {
		// Storage can be blocked (private windows, some webviews): the app still works for this run.
	}
}

/**
 * The agent this app talks to: the saved connection, the client for it and the agent's info.
 * The token is the one the agent printed for apps; it is kept in this device's storage only and is
 * never sent anywhere but to the agent.
 */
@Service()
export class AgentService {
	private readonly _saved = signal<Connection | null>(_load());
	private readonly _info = signal<AgentInfo | null>(null);

	/** The remembered connection, used to fill the connect form. */
	readonly connection = this._saved.asReadonly();
	/** The agent's info, set once a connection is checked in this run. */
	readonly info = this._info.asReadonly();
	readonly connected = computed(() => this._info() !== null);
	/** The checked agent address; projects are kept per agent address. */
	readonly url = computed(() => (this._info() ? (this._saved()?.url ?? null) : null));
	readonly client = computed(() => {
		const connection = this._saved();

		return connection && this._info() ? new AgentClient(connection) : null;
	});

	/** Checks a connection with GET /v1/info and remembers it when the agent answers compatibly. */
	async connect(connection: Connection): Promise<AgentInfo> {
		const client = new AgentClient(connection);
		const info = await client.info();
		const normalized = { url: client.url, token: connection.token.trim() };

		_save(normalized);
		this._saved.set(normalized);
		this._info.set(info);

		return info;
	}

	/** Reconnects with the remembered connection, for a reload on a deep link. */
	async resume(): Promise<boolean> {
		const connection = this._saved();

		if (!connection) {
			return false;
		}

		try {
			await this.connect(connection);

			return true;
		} catch {
			return false;
		}
	}

	/** Leaves the agent but keeps the saved connection to fill the form. */
	disconnect(): void {
		this._info.set(null);
	}

	/** Forgets the saved address and token on this device. */
	forget(): void {
		_save(null);
		this._saved.set(null);
		this._info.set(null);
	}
}

/** Screens that talk to the agent need a checked connection; a reload resumes the saved one. */
export const connectedGuard: CanActivateFn = async (_route, state) => {
	const agent = inject(AgentService);
	const router = inject(Router);

	if (agent.connected() || (await agent.resume())) {
		return true;
	}

	return router.createUrlTree(['/connect'], { queryParams: { next: state.url } });
};
