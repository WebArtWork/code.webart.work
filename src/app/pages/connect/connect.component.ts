import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { form, FormField, required, submit, validate } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { normalizeUrl } from '@wawjs/ai-client';
import { AiAgentStore, AiConnectComponent } from '@wawjs/ai-ngx';
import { TranslateDirective, TranslateService } from '@wawjs/ngx-translate';
import { ButtonDirective, InputComponent } from '@wawjs/ngx-ui';
import type { SavedAgent } from '../../feature/saved-agents/saved-agents.interface';
import { SavedAgentsService } from '../../feature/saved-agents/saved-agents.service';
import { MachinesComponent } from '../../feature/relay/machines.component';
import { RelayRemoteService } from '../../feature/relay/relay.remote.service';
import { DeviceGuideComponent } from '../../feature/device/device-guide.component';
import { DeviceComponent } from '../../feature/device/device.component';
import { DeviceService } from '../../feature/device/device.service';
import { HostService } from '../../feature/host/host.service';
import { environment } from '../../../environments/environment';
import type { HostAgent } from '@wawjs/ai-host';
import { agentError } from '../../shared/agent-error/agent-error';

/** A full http(s) address, or a path on this site. */
function isAddress(value: string): boolean {
	try {
		return !!normalizeUrl(value);
	} catch {
		return false;
	}
}

/**
 * Connect to an agent under a device name, or pick an address saved to the account. Addresses are saved
 * without tokens: on a device that has no token for an address, the user pastes it once.
 */
@Component({
	imports: [
		RouterLink,
		AiConnectComponent,
		DeviceComponent,
		DeviceGuideComponent,
		MachinesComponent,
		ButtonDirective,
		InputComponent,
		FormField,
		TranslateDirective,
	],
	templateUrl: './connect.component.html',
})
export class ConnectComponent {
	private readonly _router = inject(Router);
	private readonly _route = inject(ActivatedRoute);
	private readonly _translate = inject(TranslateService);
	private readonly _saved = inject(SavedAgentsService);

	protected readonly agent = inject(AiAgentStore);
	/** The guide is open: asked for, or a page that needs an agent sent the user here. */
	protected readonly adding = signal(this._route.snapshot.queryParamMap.has('next'));
	/** The address and token form is open. */
	protected readonly manual = signal(false);
	/** This app's origin: `waw-code --serve` allows http://localhost:4200, other origins need --cors. */
	protected readonly origin = typeof location === 'undefined' ? '' : location.origin;
	protected readonly host = inject(HostService);
	protected readonly device = inject(DeviceService);
	/** Agents this desktop app runs: connected without a token to paste. */
	protected readonly localAgents = computed(() =>
		(this.host.agents() ?? []).filter((item) => item.running),
	);
	protected readonly savedAgents = this._saved.agents;
	private readonly _remote = inject(RelayRemoteService);
	/** The account's devices are still loading: neither the guide nor the button yet. */
	protected readonly waiting = computed(() => !this._remote.error() && this._remote.devices() === null);
	/** No device of any kind yet, so the page says what one is. */
	protected readonly guide = computed(
		() =>
			!this.waiting() &&
			!this._remote.machines().length &&
			!this.agent.connected() &&
			!this.savedAgents()?.length &&
			!this.localAgents().length &&
			!this.device.state()?.accounts.length,
	);
	protected readonly savedError = this._saved.error;
	/** The connect form starts from the address in use, again when it changes. */
	private readonly _connectModel = linkedSignal({
		source: () => ({ connection: this.agent.connection(), connected: this.agent.connected() }),
		// While an agent is connected, the form is for another device, so it starts clean.
		computation: ({ connection, connected }) => ({
			name: '',
			url: (!connected && connection?.url) || environment.defaultAgentUrl,
			token: (!connected && connection?.token) || '',
		}),
	});
	/** A device was added here: the form gives way to the agent's card. */
	protected readonly added = signal(false);
	protected readonly connectForm = form(this._connectModel, (path) => {
		required(path.url, { message: 'Enter the agent address.' });
		validate(path.url, ({ value }) =>
			value() && !isAddress(value())
				? { kind: 'url', message: 'Use a full address, such as http://127.0.0.1:53011.' }
				: undefined,
		);
		required(path.token, { message: 'Paste the token the agent printed.' });
	});
	protected readonly connecting = signal(false);
	protected readonly connectError = signal('');
	/** The saved agent whose token field is open, and the one being connected. */
	protected readonly tokenFor = signal<string | null>(null);
	protected readonly busyId = signal<string | null>(null);
	protected readonly itemError = signal<{ id: string; message: string } | null>(null);
	protected readonly removeLabel = this._translate.translate('Remove');
	protected readonly connectLabel = this._translate.translate('Connect');

	private readonly _tokenModel = signal({ token: '' });
	protected readonly tokenForm = form(this._tokenModel, (path) => {
		required(path.token, { message: 'Paste the token the agent printed.' });
	});

	constructor() {
		void this.host.start();
	}

	protected async useLocal(item: Pick<HostAgent, 'name' | 'url' | 'token'>): Promise<void> {
		this.busyId.set(item.name);
		this.itemError.set(null);
		try {
			await this.agent.connect({ url: item.url, token: item.token });
			this._goNext();
			if (!this._route.snapshot.queryParamMap.get('next')) {
				void this._router.navigate(['/projects']);
			}
		} catch (error) {
			this.itemError.set({ id: item.name, message: agentError(error) });
		} finally {
			this.busyId.set(null);
		}
	}

	protected isCurrent(item: SavedAgent): boolean {
		return this.agent.connected() && this.agent.connection()?.url === item.url;
	}

	protected async connect(event: Event): Promise<void> {
		event.preventDefault();
		await submit(this.connectForm, async () => {
			const { name, url, token } = this._connectModel();

			this.connecting.set(true);
			this.connectError.set('');
			try {
				const info = await this.agent.connect({ url, token });
				const saved = this.agent.connection()?.url ?? url;

				void this._saved.remember(saved, name.trim() || this._savedName(saved) || info.agent.name);
				this.added.set(true);
				this.adding.set(false);
				this.manual.set(false);
				this._goNext();
			} catch (error) {
				this.connectError.set(agentError(error));
			} finally {
				this.connecting.set(false);
			}
			return undefined;
		});
	}

	protected forget(): void {
		this.agent.forget();
	}

	protected openProjects(): void {
		void this._router.navigate(['/projects']);
	}

	/** Uses the token this device keeps for the address, or asks for one. */
	protected async pick(item: SavedAgent): Promise<void> {
		const saved = this.agent.connection();

		this.itemError.set(null);

		if (saved?.url === item.url && saved.token) {
			await this._connect(item, saved.token);
		} else {
			this._tokenModel.set({ token: '' });
			this.tokenFor.set(item.id);
		}
	}

	protected async submitToken(event: SubmitEvent, item: SavedAgent): Promise<void> {
		event.preventDefault();
		await submit(this.tokenForm, async (fields) => {
			await this._connect(item, fields().value().token);
			return undefined;
		});
	}

	protected cancelToken(): void {
		this.tokenFor.set(null);
	}

	protected async remove(item: SavedAgent): Promise<void> {
		try {
			await this._saved.remove(item.id);
		} catch (error) {
			console.error(error);
			this.itemError.set({ id: item.id, message: 'Could not remove it. Try again.' });
		}
	}

	private async _connect(item: SavedAgent, token: string): Promise<void> {
		this.busyId.set(item.id);

		try {
			const info = await this.agent.connect({ url: item.url, token });

			this.tokenFor.set(null);
			void this._saved.remember(item.url, item.name || info.agent.name);
			this._goNext();
		} catch (error) {
			this.itemError.set({ id: item.id, message: agentError(error) });
		} finally {
			this.busyId.set(null);
		}
	}

	/** The name this address was saved with, so connecting again without one keeps it. */
	private _savedName(url: string): string {
		return this.savedAgents()?.find((item) => item.url === url)?.name ?? '';
	}

	/** Arrived from a deep link (the connected guard adds ?next=): go back to it. */
	private _goNext(): void {
		const next = this._route.snapshot.queryParamMap.get('next');

		if (next?.startsWith('/') && !next.startsWith('//')) {
			void this._router.navigateByUrl(next);
		}
	}
}
