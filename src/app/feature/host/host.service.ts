import { isPlatformBrowser } from '@angular/common';
import { computed, inject, PLATFORM_ID, Service, signal } from '@angular/core';
import { describeError } from '@wawjs/ai-client';
import {
	AiHost,
	detectServerHost,
	hostAvailable,
	HostServerClient,
	type AiHostPlugin,
	type CatalogAgent,
	type DomainState,
	type HostAgent,
	type HostStatus,
	type OllamaState,
	type PullProgressEvent,
	type ServerInfo,
} from '@wawjs/ai-host';
import { environment } from '../../../environments/environment';

/**
 * The agent host the app can manage, from @wawjs/ai-host: this computer in the desktop app (Electron's
 * main process), or the server this site is served by (`ai-host serve` behind nginx; the app signs in
 * to it with the host key and sets the site's domain there). In a plain browser neither is there and
 * `available()` stays false.
 */
@Service()
export class HostService {
	private readonly _isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
	private readonly _keyStorage = `${environment.appId}.hostKey`;

	/** True in the desktop app. */
	readonly desktop = this._isBrowser && hostAvailable();
	/** The server host this site is served by; null on other sites and in the desktop app. */
	readonly server = signal<ServerInfo | null>(null);
	/** Signed in to the server host with its key. */
	readonly serverSignedIn = signal(false);
	/** The host can be managed now: the desktop app, or a server host the app is signed in to. */
	readonly available = computed(() => this.desktop || this.serverSignedIn());
	/** "This computer" or "This server", for links and titles. */
	readonly place = computed(() => (this.server() ? 'This server' : 'This computer'));

	readonly status = signal<HostStatus | null>(null);
	readonly agents = signal<HostAgent[] | null>(null);
	readonly catalog = signal<CatalogAgent[] | null>(null);
	readonly ollama = signal<OllamaState | null>(null);
	readonly domain = signal<DomainState | null>(null);
	/** Downloads in progress, by model name. */
	readonly pulls = signal<Record<string, PullProgressEvent>>({});
	/** What is running now: an agent name, a model name, 'ollama' or 'domain'. */
	readonly busy = signal<string | null>(null);
	readonly error = signal<string | null>(null);

	private _key: string | null = null;
	private readonly _client = new HostServerClient(() => this._key);
	private _listening = false;
	private readonly _ready: Promise<void>;

	constructor() {
		this._ready = this._isBrowser && !this.desktop ? this._detect() : Promise.resolve();
	}

	private get _api(): AiHostPlugin {
		return this.desktop ? AiHost : this._client;
	}

	/** Resolves once the app knows whether it runs on a server host and whether the saved key works. */
	whenReady(): Promise<void> {
		return this._ready;
	}

	private async _detect(): Promise<void> {
		const info = await detectServerHost();
		this.server.set(info);
		if (!info) {
			return;
		}
		try {
			this._key = localStorage.getItem(this._keyStorage);
		} catch {
			this._key = null;
		}
		if (this._key) {
			this.serverSignedIn.set(await this._client.checkKey().catch(() => false));
		}
	}

	/** Signs in to the server host; false when the key is wrong. */
	async signInToServer(key: string): Promise<boolean> {
		this.error.set(null);
		this._key = key.trim();
		let ok = false;
		try {
			ok = await this._client.checkKey();
		} catch (error) {
			this.error.set(describeError(error));
		}
		this.serverSignedIn.set(ok);
		if (ok) {
			try {
				localStorage.setItem(this._keyStorage, this._key);
			} catch {
				// Storage can be blocked: signed in for this visit only.
			}
		} else {
			this._key = null;
		}
		return ok;
	}

	signOutOfServer(): void {
		this._key = null;
		this.serverSignedIn.set(false);
		this._client.close();
		this._listening = false;
		try {
			localStorage.removeItem(this._keyStorage);
		} catch {
			// Nothing saved.
		}
	}

	/** Loads everything once and keeps the agent list and downloads current. */
	async start(): Promise<void> {
		await this._ready;
		if (!this.available()) {
			return;
		}
		if (!this._listening) {
			this._listening = true;
			await this._api.addListener('agentsChanged', () => void this.reloadAgents());
			await this._api.addListener('pullProgress', (event) => this._onPull(event));
		}
		await Promise.all([
			this.reloadAgents(),
			this._quiet(async () => this.status.set(await this._api.status())),
			this._quiet(async () => this.catalog.set((await this._api.catalog()).agents)),
			this.desktop ? this.reloadOllama() : this._quiet(async () => this.domain.set(await this._client.domain())),
		]);
	}

	async reloadAgents(): Promise<void> {
		if (this.available()) {
			await this._quiet(async () => this.agents.set((await this._api.agents()).agents));
		}
	}

	async reloadOllama(): Promise<void> {
		if (this.available()) {
			await this._quiet(async () => this.ollama.set(await this._api.ollama()));
		}
	}

	install(target: { name?: string; package?: string }): Promise<boolean> {
		return this._run(target.name ?? target.package ?? '', async () => {
			const agent = await this._api.install(target);
			await this._api.start({ name: agent.name }).catch(() => undefined);
		});
	}

	startAgent(name: string): Promise<boolean> {
		return this._run(name, () => this._api.start({ name }));
	}

	stopAgent(name: string): Promise<boolean> {
		return this._run(name, () => this._api.stop({ name }));
	}

	update(name: string): Promise<boolean> {
		return this._run(name, () => this._api.update({ name }));
	}

	uninstall(name: string): Promise<boolean> {
		return this._run(name, () => this._api.uninstall({ name }));
	}

	setAutostart(name: string, autostart: boolean): Promise<boolean> {
		return this._run(name, () => this._api.setAutostart({ name, autostart }));
	}

	setEnv(name: string, set: Record<string, string>, unset: string[] = []): Promise<boolean> {
		return this._run(name, () => this._api.setEnv({ name, set, unset }));
	}

	async logs(name: string): Promise<string[]> {
		return (await this._api.logs({ name })).lines;
	}

	/** Server host only: points the site at a domain and gets its HTTPS certificate. */
	setDomain(domain: string, email: string): Promise<boolean> {
		return this._run('domain', async () =>
			this.domain.set(await this._client.setDomain({ domain, ...(email ? { email } : {}) })),
		);
	}

	removeDomain(): Promise<boolean> {
		return this._run('domain', async () => this.domain.set(await this._client.removeDomain()));
	}

	installOllama(): Promise<boolean> {
		return this._run('ollama', async () => this.ollama.set(await this._api.installOllama()));
	}

	startOllama(): Promise<boolean> {
		return this._run('ollama', async () => this.ollama.set(await this._api.startOllama()));
	}

	async pullModel(name: string): Promise<void> {
		this.error.set(null);
		this.pulls.update((all) => ({
			...all,
			[name]: { name, status: 'starting', percent: 0, completedBytes: 0, totalBytes: 0 },
		}));
		try {
			await this._api.pullModel({ name });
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
		return this._run(name, async () => this.ollama.set(await this._api.removeModel({ name })));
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
