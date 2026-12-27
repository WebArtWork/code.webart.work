import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { isDesktopApp } from '../../feature/auth/desktop-google-auth';
import { parseUsage } from '../../feature/device/device.model';
import { UsageComponent } from '../../feature/device/usage.component';
import { RelayHostService } from '../../feature/relay/relay.host.service';
import { DESKTOP_DOWNLOAD_URL, type RelayDevice, type RelaySessionInfo } from '../../feature/relay/relay.model';
import { RelayRemoteService } from '../../feature/relay/relay.remote.service';
import { TrPipe } from '../../shared/translate/tr.pipe';

/**
 * Remote launch: share this device's agent with the account's other devices, or pick another device
 * and work with its agent. Everything travels through the account's own Firestore documents.
 */
@Component({
	imports: [RouterLink, TrPipe, UsageComponent],
	template: `
		<div class="app-page max-w-4xl">
			<h1 class="text-2xl font-semibold text-[var(--c-text-strong)]">{{ 'Remote launch' | tr }}</h1>
			<p class="mt-2 text-sm text-[var(--c-text)]">
				{{
					'Write a prompt on one device and watch the answer on another. The agent runs where it is installed.'
						| tr
				}}
			</p>

			<section class="mt-6 rounded-2xl border border-[var(--c-border)] bg-[var(--c-bg-secondary)] p-4">
				<h2 class="text-lg font-semibold text-[var(--c-text-strong)]">{{ 'This device' | tr }}</h2>

				<label class="mt-3 flex flex-col gap-1 text-sm">
					<span>{{ 'Device name' | tr }}</span>
					<input
						class="theme-focus min-h-11 rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-primary)] px-3"
						[value]="host.deviceName()"
						(change)="host.setDeviceName($any($event.target).value)"
						maxlength="80"
					/>
				</label>

				<label class="mt-3 flex min-h-11 items-center gap-3 text-sm">
					<input
						type="checkbox"
						class="h-5 w-5"
						[checked]="host.sharing()"
						(change)="host.setSharing($any($event.target).checked)"
					/>
					<span>{{ 'Let my other devices use the agent connected here' | tr }}</span>
				</label>

				<label class="mt-1 flex min-h-11 items-center gap-3 text-sm">
					<input
						type="checkbox"
						class="h-5 w-5"
						[checked]="host.allowRemoteApprovals()"
						(change)="host.setAllowRemoteApprovals($any($event.target).checked)"
					/>
					<span>{{ 'Also let them approve actions that change files or run commands' | tr }}</span>
				</label>

				<p class="mt-2 text-sm" role="status">
					@switch (host.state()) {
						@case ('on') {
							{{ 'Shared. Keep this app open.' | tr }}
						}
						@case ('starting') {
							{{ 'Starting' | tr }}
						}
						@case ('error') {
							{{ 'The relay stopped' | tr }}: {{ host.message() }}
						}
						@default {
							@if (host.message()) {
								{{ host.message() | tr }}
							}
						}
					}
				</p>

					@if (host.state() === 'on') {
						<p class="mt-3 rounded-xl bg-[var(--c-bg-primary)] p-3 text-sm">
							{{
								'On your phone or another computer, open code.webart.work, sign in with this account and choose this device under Other devices. No token and no terminal needed.'
									| tr
							}}
						</p>
					}

					@if (!desktop) {
						<p class="mt-3 text-sm">
							{{
								'Sharing this computer needs the desktop app: it installs and starts the agent for you, no terminal.'
									| tr
							}}
						</p>
						<a
							class="theme-interactive theme-focus mt-2 inline-flex min-h-11 items-center rounded-full border border-[var(--c-border)] px-4 text-sm font-medium"
							[href]="downloadUrl"
							target="_blank"
							rel="noopener"
							>{{ 'Download the desktop app' | tr }}</a
						>
					}
			</section>

			<section class="mt-6">
				<h2 class="text-lg font-semibold text-[var(--c-text-strong)]">{{ 'Other devices' | tr }}</h2>

				@if (remote.error()) {
					<p class="mt-2 text-sm text-red-600" role="alert">{{ remote.error() | tr }}</p>
				}

				@if (remote.devices() === null) {
					@if (!remote.error()) {
						<p class="mt-2 text-sm">{{ 'Loading…' | tr }}</p>
					}
				} @else {
					@for (device of others(); track device.id) {
						<div class="mt-3 rounded-2xl border border-[var(--c-border)] bg-[var(--c-bg-secondary)] p-4">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<div>
									<p class="font-medium text-[var(--c-text-strong)]">{{ device.name }}</p>
									<p class="text-sm">{{ device.agentName }}</p>
								</div>
								<button
									class="theme-interactive theme-focus min-h-11 rounded-full bg-[var(--c-accent)] px-4 text-sm font-medium text-white"
									(click)="open(device)"
									type="button"
								>
									{{ selected()?.id === device.id ? ('Hide' | tr) : ('Open' | tr) }}
								</button>
							</div>

							@if (device.limits; as limits) {
								<app-usage class="mt-3 block" [usage]="limits" />
							}

							@if (selected()?.id === device.id) {
								<div class="mt-3 flex flex-col gap-2">
									<button
										class="theme-interactive theme-focus min-h-11 rounded-xl border border-[var(--c-border)] px-3 text-left text-sm font-medium"
										(click)="create(device)"
										[disabled]="creating()"
										type="button"
									>
										{{ 'New session' | tr }}
									</button>
									@for (session of sessions(); track session.id) {
										<a
											class="theme-interactive theme-focus min-h-11 rounded-xl border border-[var(--c-border)] px-3 py-2 text-sm"
											[routerLink]="['/remote', device.id, session.id]"
											>{{ session.title || session.id }}</a
										>
									}
									@if (failure()) {
										<p class="text-sm text-red-600" role="alert">{{ failure() }}</p>
									}
								</div>
							}
						</div>
					} @empty {
						<p class="mt-2 text-sm">
							{{
								'No other device is sharing its agent. Open this page on that device and turn sharing on.'
									| tr
							}}
						</p>
					}
				}
			</section>
		</div>
	`,
})
export class RemoteComponent {
	private readonly _router = inject(Router);
	private readonly _destroy = inject(DestroyRef);
	private _stopSessions: (() => void) | null = null;

	protected readonly desktop = isDesktopApp();
	protected readonly downloadUrl = DESKTOP_DOWNLOAD_URL;
	protected readonly host = inject(RelayHostService);
	protected readonly remote = inject(RelayRemoteService);
	protected readonly selected = signal<RelayDevice | null>(null);
	protected readonly sessions = signal<RelaySessionInfo[]>([]);
	protected readonly creating = signal(false);
	protected readonly failure = signal('');

	/** Agents of one computer stay together. */
	protected readonly others = computed(() =>
		this.remote
			.online()
			.filter((device) => device.id !== this.host.deviceId())
			.map((device) => ({ ...device, limits: parseUsage(device.usage) }))
			.sort((a, b) => (a.machineId ?? a.id).localeCompare(b.machineId ?? b.id) || a.agentName.localeCompare(b.agentName)),
	);

	constructor() {
		this._destroy.onDestroy(() => this._stopSessions?.());

		// A device that went offline closes its panel.
		effect(() => {
			const current = this.selected();

			if (current && !this.remote.online().some((d) => d.id === current.id)) {
				untracked(() => this._select(null));
			}
		});
	}

	protected open(device: RelayDevice) {
		this._select(this.selected()?.id === device.id ? null : device);
	}

	protected async create(device: RelayDevice) {
		this.creating.set(true);
		this.failure.set('');

		try {
			const store = this.remote.store();
			const id = await store.sendCommand(device.id, { type: 'createSession' });
			const sessionId = await new Promise<string>((resolve, reject) => {
				const timer = setTimeout(() => reject(new Error('The device did not answer.')), 30_000);
				let stop: (() => void) | undefined;
				const end = () => {
					clearTimeout(timer);
					stop?.();
				};

				void store
					.watchCommand(
						device.id,
						id,
						(command) => {
							if (command?.status === 'done' && command.resultSessionId) {
								end();
								resolve(command.resultSessionId);
							} else if (command?.status === 'error') {
								end();
								reject(new Error(command.error ?? 'Failed.'));
							}
						},
						(error) => {
							end();
							reject(error);
						},
					)
					.then((unsubscribe) => (stop = unsubscribe));
			});

			await this._router.navigate(['/remote', device.id, sessionId]);
		} catch (error) {
			this.failure.set(error instanceof Error ? error.message : 'Failed.');
		} finally {
			this.creating.set(false);
		}
	}

	private _select(device: RelayDevice | null) {
		this._stopSessions?.();
		this._stopSessions = null;
		this.selected.set(device);
		this.sessions.set([]);
		this.failure.set('');

		if (device) {
			void this.remote
				.store()
				.watchSessions(device.id, (list) => this.sessions.set(list), console.error)
				.then((stop) => {
					if (this.selected()?.id === device.id) {
						this._stopSessions = stop;
					} else {
						stop();
					}
				});
		}
	}
}
