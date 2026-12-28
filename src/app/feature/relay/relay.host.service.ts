import { isPlatformBrowser } from '@angular/common';
import { computed, effect, inject, PLATFORM_ID, Service, signal, untracked } from '@angular/core';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { isDesktopApp } from '../auth/desktop-google-auth';
import { DeviceService } from '../device/device.service';
import { firestoreRelayStore } from './relay.api';
import { RelayBridge } from './relay.bridge';
import { cleanName, defaultDeviceName, defaultSharing, newComputerId, newId, otherHost, type Decision, type PendingApproval, MAX_PROMPT } from './relay.model';

export type HostState = 'off' | 'starting' | 'on' | 'error';

/**
 * This device as a relay host: while sharing is on and an agent is connected, other devices of the
 * same Google account can send prompts to the agent and watch the answers. The settings stay on this
 * device. The agent token is used here only and never written to Firestore.
 */
@Service()
export class RelayHostService {
	private readonly _auth = inject(AuthService);
	private readonly _agent = inject(AiAgentStore);
	private readonly _device = inject(DeviceService);
	private readonly _browser = isPlatformBrowser(inject(PLATFORM_ID));
	private readonly _prefix = `${environment.appId}.relay.`;
	private _bridge: RelayBridge | null = null;
	private _run = 0;
	private readonly _computers = new Map<string, string>();

	readonly sharing = signal(defaultSharing(this._read('share'), isDesktopApp()));
	readonly allowRemoteApprovals = signal(this._read('approvals') === '1');
	readonly deviceId = signal(this._deviceId());
	readonly deviceName = signal(this._read('name') || this._defaultName());
	readonly state = signal<HostState>('off');
	readonly message = signal('');
	/** Approvals a remote turn waits for, to answer at this computer. */
	readonly pending = signal<PendingApproval[]>([]);

	private readonly _deviceShares = computed(() => this._device.shares(this._agent.connection()?.url ?? '', this._auth.account()?.email ?? ''));

	/** The connected agent when waw-code-device runs it but does not share it itself; as text, so that its state does not restart the bridge. */
	private readonly _place = computed(() => JSON.stringify(this._device.place(this._agent.connection()?.url ?? '')));

	constructor() {
		if (!this._browser) {
			return;
		}

		effect(() => {
			const uid = this._auth.account()?.uid;
			const client = this._agent.client();
			const info = this._agent.info();
			// The device in the background offers its agents to this account itself: not twice.
			const on = this.sharing() && !this._deviceShares();

			this.allowRemoteApprovals();
			this.deviceName();

			const place = JSON.parse(this._place()) as ReturnType<DeviceService['place']>;
			const elsewhere = this.computerOf(this._agent.connection()?.url ?? '');

			untracked(() => void this._apply(on ? uid : undefined, client, place?.agentName ?? info?.agent.name ?? '', { ...(place ? { machineId: place.machineId, name: place.name } : elsewhere ? { machineId: elsewhere } : {}), model: info?.model }));
		});
	}

	setSharing(on: boolean) {
		this.sharing.set(on);
		this._write('share', on ? '1' : '0');
	}

	setAllowRemoteApprovals(on: boolean) {
		this.allowRemoteApprovals.set(on);
		this._write('approvals', on ? '1' : '0');
	}

	setDeviceName(name: string) {
		const clean = cleanName(name) || this._defaultName();

		this.deviceName.set(clean);
		this._write('name', clean);
	}

	/**
	 * A made-up id for the other computer of this address, the same each time; empty for this computer. Two servers
	 * with agents of one name stay two, and the address itself is told to nobody.
	 */
	computerOf(url: string): string {
		const host = otherHost(url);

		if (!host) {
			return '';
		}

		const saved = this._read(`computer.${host}`) || this._computers.get(host);
		const id = saved || newComputerId();

		if (!saved) {
			// Kept here too: storage may be off.
			this._computers.set(host, id);
			this._write(`computer.${host}`, id);
		}

		return id;
	}

	async resolve(callId: string, decision: Decision): Promise<void> {
		await this._bridge?.resolve(callId, decision);
	}

	private async _apply(
		uid: string | undefined,
		client: ReturnType<AiAgentStore['client']>,
		agentName: string,
		extra: { machineId?: string; name?: string; model?: string },
	) {
		const run = ++this._run;
		const old = this._bridge;

		this._bridge = null;
		this.pending.set([]);
		await old?.stop();

		if (run !== this._run) {
			return;
		}

		if (!uid || !client) {
			this.state.set('off');
			this.message.set(uid && !client ? 'Connect an agent first.' : '');
			return;
		}

		const bridge = new RelayBridge({
			store: firestoreRelayStore(uid),
			client,
			device: {
				id: this.deviceId(),
				name: this.deviceName(),
				platform: isDesktopApp() ? 'app' : 'browser',
				agentName,
				maxPrompt: MAX_PROMPT,
				...extra,
			},
			allowRemoteApprovals: () => this.allowRemoteApprovals(),
			onPending: (list) => this.pending.set(list),
			// Removed on another device: it stays off the list until sharing is turned on here again.
			onRemoved: () => run === this._run && this.setSharing(false),
			onState: (state, message) => {
				if (run === this._run) {
					this.state.set(state);
					this.message.set(message ?? '');
				}
			},
		});

		this._bridge = bridge;
		await bridge.start();
	}

	private _defaultName() {
		return defaultDeviceName(navigator.userAgent, isDesktopApp());
	}

	private _deviceId(): string {
		if (!this._browser) {
			return 'server';
		}

		const saved = this._read('device');

		if (saved) {
			return saved;
		}

		const id = newId('d');

		this._write('device', id);

		return id;
	}

	private _read(key: string): string {
		try {
			return this._browser ? (localStorage.getItem(this._prefix + key) ?? '') : '';
		} catch {
			return '';
		}
	}

	private _write(key: string, value: string) {
		try {
			localStorage.setItem(this._prefix + key, value);
		} catch {
			// Private mode: the setting lasts until the page closes.
		}
	}
}
