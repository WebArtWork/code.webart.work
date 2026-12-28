import { computed, Service, signal } from '@angular/core';
import { isDesktopApp } from '../auth/desktop-google-auth';
import type { AccountKind, DeviceAccount, DeviceState } from './device.model';

/** The desktop app answers this request (electron/device.ts) with the `desktop-device` window event. */
const DESKTOP_DEVICE_URL = 'https://desktop-device.invalid/run';
const DEVICE_EVENT = 'desktop-device';
const POLL_MS = 4000;

interface Found {
	id: string;
	installed: boolean;
	url?: string;
	token?: string;
	error?: string;
}

export type DevicePhase = 'looking' | 'missing' | 'stopped' | 'running';

/**
 * This computer as a wawCode device (@wawjs/waw-code-device): its Codex, Claude and Grok accounts, their limits and local
 * models. Only in the desktop app, which finds and installs it; the rest goes to the device's API on 127.0.0.1.
 */
@Service()
export class DeviceService {
	readonly available = isDesktopApp();
	readonly phase = signal<DevicePhase>('looking');
	readonly state = signal<DeviceState | null>(null);
	/** What is being done: `install`, `start`, or the id of an account or model. */
	readonly busy = signal('');
	readonly error = signal('');
	/** Accounts that can take a session now. */
	readonly ready = computed(() => (this.state()?.accounts ?? []).filter((account) => account.state === 'ready'));

	private _connection: { url: string; token: string } | null = null;
	private _polling = false;
	private _finding: Promise<void> | null = null;

	constructor() {
		if (this.available) {
			void this.find();
		}
	}

	/** Looks for the device once; later calls wait for the same answer. */
	find(): Promise<void> {
		return (this._finding ??= this._ask('find').then((found) => this._found(found)));
	}

	async install(): Promise<void> {
		await this._bridge('install');
	}

	async start(): Promise<void> {
		await this._bridge('start');
	}

	/** True when the device itself offers this agent to the other devices of this Google account. */
	shares(url: string, email: string): boolean {
		const state = this.state();

		return !!state?.linked && !!email && state.linked.email.toLowerCase() === email.toLowerCase() && [...state.accounts, ...state.agents].some((agent) => agent.url === url);
	}

	/** The agent with this address as other devices see it, when waw-code-device runs it. */
	place(url: string): { machineId: string; name: string; agentName: string } | null {
		const state = this.state();
		const agent = state && [...state.accounts, ...state.agents].find((item) => item.url === url);

		return state?.id && agent ? { machineId: state.id, name: state.name, agentName: agent.title } : null;
	}

	addAccount(kind: AccountKind, name: string): Promise<boolean> {
		return this._do(kind, () => this._call('POST', '/accounts', { kind, ...(name.trim() ? { name: name.trim() } : {}) }));
	}

	/** Starts the sign-in and opens the provider's page in the system browser. */
	login(account: DeviceAccount): Promise<boolean> {
		return this._do(account.id, async () => {
			const step = await this._call<{ url: string }>('POST', `${this._path(account)}/login`, { method: 'browser' });

			// Claude Code and Grok open the page by themselves.
			if (account.kind === 'codex') {
				this.openPage(step.url);
			}
		});
	}

	sendCode(account: DeviceAccount, code: string): Promise<boolean> {
		return this._do(account.id, () => this._call('POST', `${this._path(account)}/code`, { code }));
	}

	cancelLogin(account: DeviceAccount): Promise<boolean> {
		return this._do(account.id, () => this._call('DELETE', `${this._path(account)}/login`));
	}

	logout(account: DeviceAccount): Promise<boolean> {
		return this._do(account.id, () => this._call('POST', `${this._path(account)}/logout`));
	}

	remove(account: DeviceAccount): Promise<boolean> {
		return this._do(account.id, () => this._call('DELETE', this._path(account)));
	}

	retry(account: DeviceAccount): Promise<boolean> {
		return this._do(account.id, () => this._call('POST', `${this._path(account)}/retry`));
	}

	refreshUsage(account: DeviceAccount): Promise<boolean> {
		return this._do(account.id, () => this._call('POST', `${this._path(account)}/usage`));
	}

	installModel(name: string): Promise<boolean> {
		return this._do(name, () => this._call('POST', `/models/${encodeURIComponent(name)}`));
	}

	/** The sign-in page of the wawCode account, in the system browser; the device waits for its answer. */
	link(): Promise<boolean> {
		return this._do('link', async () => this.openPage((await this._call<{ url: string }>('POST', '/link/browser')).url));
	}

	unlink(): Promise<boolean> {
		return this._do('link', () => this._call('DELETE', '/link'));
	}

	setRemoteApprovals(allowRemoteApprovals: boolean): Promise<boolean> {
		return this._do('approvals', () => this._call('PATCH', '/settings', { allowRemoteApprovals }));
	}

	answer(callId: string, decision: 'approve' | 'deny'): Promise<boolean> {
		return this._do(callId, () => this._call('POST', `/approvals/${encodeURIComponent(callId)}`, { decision }));
	}

	openPage(url: string): void {
		if (url.startsWith('https://')) {
			window.open(url);
		}
	}

	private _path(account: DeviceAccount): string {
		return `/accounts/${encodeURIComponent(account.id)}`;
	}

	private async _bridge(action: 'install' | 'start'): Promise<void> {
		this.busy.set(action);
		this.error.set('');

		try {
			await this._found(await this._ask(action));
		} finally {
			this.busy.set('');
		}
	}

	private async _found(found: Found): Promise<void> {
		this.error.set(found.error ?? '');

		if (!found.url || !found.token) {
			this._connection = null;
			this.state.set(null);
			this.phase.set(found.installed ? 'stopped' : 'missing');
			return;
		}

		this._connection = { url: found.url, token: found.token };
		await this._refresh();
		void this._poll();
	}

	private async _poll(): Promise<void> {
		if (this._polling) {
			return;
		}

		this._polling = true;

		while (this._connection) {
			await new Promise((done) => setTimeout(done, POLL_MS));

			if (!document.hidden) {
				await this._refresh();
			}
		}

		this._polling = false;
	}

	private async _refresh(): Promise<void> {
		try {
			this.state.set(await this._call<DeviceState>('GET', '/state'));
			this.phase.set('running');
		} catch {
			// It may restart, on another port too: ask the desktop app where it is now.
			const found = await this._ask('find');

			if (found.url && found.token) {
				this._connection = { url: found.url, token: found.token };
			} else {
				this.phase.set('stopped');
				this.state.set(null);
			}
		}
	}

	private async _do(target: string, action: () => Promise<unknown>): Promise<boolean> {
		this.busy.set(target);
		this.error.set('');

		try {
			await action();
			await this._refresh();

			return true;
		} catch (error) {
			this.error.set(error instanceof Error ? error.message : 'Failed.');

			return false;
		} finally {
			this.busy.set('');
		}
	}

	private async _call<T>(method: string, path: string, body?: unknown): Promise<T> {
		if (!this._connection) {
			throw new Error('The device does not run.');
		}

		const response = await fetch(`${this._connection.url}${path}`, {
			method,
			headers: { authorization: `Bearer ${this._connection.token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
			...(body ? { body: JSON.stringify(body) } : {}),
		});
		const text = await response.text();
		const answer = text ? (JSON.parse(text) as { error?: string }) : undefined;

		if (!response.ok) {
			throw new Error(answer?.error ?? `The device answered ${response.status}.`);
		}

		return answer as T;
	}

	private _ask(action: 'find' | 'install' | 'start'): Promise<Found> {
		const id = crypto.randomUUID();

		return new Promise((resolve) => {
			const onAnswer = (event: Event) => {
				const detail = (event as CustomEvent<Found>).detail;

				if (detail?.id === id) {
					window.removeEventListener(DEVICE_EVENT, onAnswer);
					resolve(detail);
				}
			};

			window.addEventListener(DEVICE_EVENT, onAnswer);
			window.open(`${DESKTOP_DEVICE_URL}?${new URLSearchParams({ id, action })}`);
		});
	}
}
