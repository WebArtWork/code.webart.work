import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID, Service, signal } from '@angular/core';
import { describeError } from '@wawjs/ai-client';
import {
	AiHost,
	hostAvailable,
	type CatalogAgent,
	type HostAgent,
	type HostStatus,
	type OllamaState,
	type PullProgressEvent,
} from '@wawjs/ai-host';

/**
 * This computer as an agent host, in the desktop app: the agents installed here, the catalog, and
 * Ollama with its models. The work runs in Electron's main process (@wawjs/ai-host); in a browser
 * `available` is false and nothing here is called.
 */
@Service()
export class HostService {
	readonly available = isPlatformBrowser(inject(PLATFORM_ID)) && hostAvailable();

	readonly status = signal<HostStatus | null>(null);
	readonly agents = signal<HostAgent[] | null>(null);
	readonly catalog = signal<CatalogAgent[] | null>(null);
	readonly ollama = signal<OllamaState | null>(null);
	/** Downloads in progress, by model name. */
	readonly pulls = signal<Record<string, PullProgressEvent>>({});
	/** What is running now: an agent name, a model name, or 'ollama'. */
	readonly busy = signal<string | null>(null);
	readonly error = signal<string | null>(null);

	private _listening = false;

	/** Loads everything once and keeps the agent list and downloads current. */
	async start(): Promise<void> {
		if (!this.available) {
			return;
		}
		if (!this._listening) {
			this._listening = true;
			await AiHost.addListener('agentsChanged', () => void this.reloadAgents());
			await AiHost.addListener('pullProgress', (event) => this._onPull(event));
		}
		await Promise.all([
			this.reloadAgents(),
			this._quiet(async () => this.status.set(await AiHost.status())),
			this._quiet(async () => this.catalog.set((await AiHost.catalog()).agents)),
			this.reloadOllama(),
		]);
	}

	async reloadAgents(): Promise<void> {
		if (this.available) {
			await this._quiet(async () => this.agents.set((await AiHost.agents()).agents));
		}
	}

	async reloadOllama(): Promise<void> {
		if (this.available) {
			await this._quiet(async () => this.ollama.set(await AiHost.ollama()));
		}
	}

	install(target: { name?: string; package?: string }): Promise<boolean> {
		return this._run(target.name ?? target.package ?? '', async () => {
			const agent = await AiHost.install(target);
			await AiHost.start({ name: agent.name }).catch(() => undefined);
		});
	}

	startAgent(name: string): Promise<boolean> {
		return this._run(name, () => AiHost.start({ name }));
	}

	stopAgent(name: string): Promise<boolean> {
		return this._run(name, () => AiHost.stop({ name }));
	}

	update(name: string): Promise<boolean> {
		return this._run(name, () => AiHost.update({ name }));
	}

	uninstall(name: string): Promise<boolean> {
		return this._run(name, () => AiHost.uninstall({ name }));
	}

	setAutostart(name: string, autostart: boolean): Promise<boolean> {
		return this._run(name, () => AiHost.setAutostart({ name, autostart }));
	}

	setEnv(name: string, set: Record<string, string>, unset: string[] = []): Promise<boolean> {
		return this._run(name, () => AiHost.setEnv({ name, set, unset }));
	}

	async logs(name: string): Promise<string[]> {
		return (await AiHost.logs({ name })).lines;
	}

	installOllama(): Promise<boolean> {
		return this._run('ollama', async () => this.ollama.set(await AiHost.installOllama()));
	}

	startOllama(): Promise<boolean> {
		return this._run('ollama', async () => this.ollama.set(await AiHost.startOllama()));
	}

	async pullModel(name: string): Promise<void> {
		this.error.set(null);
		this.pulls.update((all) => ({
			...all,
			[name]: { name, status: 'starting', percent: 0, completedBytes: 0, totalBytes: 0 },
		}));
		try {
			await AiHost.pullModel({ name });
		} catch (error) {
			this._onPull({
				name,
				status: 'error',
				percent: 0,
				completedBytes: 0,
				totalBytes: 0,
				done: true,
				error: describeError(error),
			});
		}
	}

	removeModel(name: string): Promise<boolean> {
		return this._run(name, async () => this.ollama.set(await AiHost.removeModel({ name })));
	}

	private _onPull(event: PullProgressEvent): void {
		if (!event.done) {
			this.pulls.update((all) => ({ ...all, [event.name]: event }));
			return;
		}
		this.pulls.update((all) => {
			const { [event.name]: _finished, ...rest } = all;
			return rest;
		});
		if (event.error) {
			this.error.set(event.error);
		}
		void this.reloadOllama();
	}

	/** Runs an action with a busy marker; the error, if any, is shown by the page. */
	private async _run(target: string, action: () => Promise<unknown>): Promise<boolean> {
		this.busy.set(target);
		this.error.set(null);
		try {
			await action();
			return true;
		} catch (error) {
			this.error.set(describeError(error));
			return false;
		} finally {
			this.busy.set(null);
			await this.reloadAgents();
		}
	}

	private async _quiet(action: () => Promise<void>): Promise<void> {
		try {
			await action();
		} catch (error) {
			this.error.set(describeError(error));
		}
	}
}
