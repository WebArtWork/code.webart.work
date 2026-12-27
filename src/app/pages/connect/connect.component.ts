import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { TranslateDirective, TranslateService } from '@wawjs/ngx-translate';
import { ButtonDirective, InputComponent } from '@wawjs/ngx-ui';
import type { SavedAgent } from '../../feature/saved-agents/saved-agents.interface';
import { SavedAgentsService } from '../../feature/saved-agents/saved-agents.service';
import { MachinesComponent } from '../../feature/relay/machines.component';
import { RelayHostService } from '../../feature/relay/relay.host.service';
import { RelayRemoteService } from '../../feature/relay/relay.remote.service';
import { SharingComponent } from '../../feature/relay/sharing.component';
import { isDesktopApp } from '../../feature/auth/desktop-google-auth';
import { DeviceGuideComponent } from '../../feature/device/device-guide.component';
import { DeviceComponent } from '../../feature/device/device.component';
import { DeviceService } from '../../feature/device/device.service';
import { HostService } from '../../feature/host/host.service';
import type { HostAgent } from '@wawjs/ai-host';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { ModelSelectComponent } from '../../feature/choice/model-select.component';
import { agentError } from '../../shared/agent-error/agent-error';

/**
 * The account's devices, the agents this desktop app runs, and the agent addresses saved to the account.
 * Addresses are saved without tokens: on a device that has no token for an address, the user pastes it once.
 */
@Component({
	imports: [
		RouterLink,
		DeviceComponent,
		DeviceGuideComponent,
		MachinesComponent,
		ModelSelectComponent,
		SharingComponent,
		ButtonDirective,
		InputComponent,
		FormField,
		TranslateDirective,
		TrPipe,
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
	protected readonly host = inject(HostService);
	/**
	 * The sharing switches: in the desktop app, and in a browser that was left sharing its agent, so it
	 * can be turned off. Read once, so they do not vanish while being changed.
	 */
	protected readonly canShare = inject(RelayHostService).sharing() || isDesktopApp();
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

	/** Arrived from a deep link (the connected guard adds ?next=): go back to it. */
	private _goNext(): void {
		const next = this._route.snapshot.queryParamMap.get('next');

		if (next?.startsWith('/') && !next.startsWith('//')) {
			void this._router.navigateByUrl(next);
		}
	}
}
