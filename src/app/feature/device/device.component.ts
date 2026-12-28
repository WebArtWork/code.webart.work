import { Component, inject, output, signal } from '@angular/core';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { accountKinds, KIND_LABELS, modelNote, STATE_LABELS, type AccountKind, type DeviceAccount } from './device.model';
import { DeviceService } from './device.service';
import { UsageComponent } from './usage.component';

/** This computer as a device: Codex, Claude and Grok accounts with their sign-in and limits, local models and the link to other devices. */
@Component({
	selector: 'app-device',
	imports: [ButtonDirective, TrPipe, UsageComponent],
	template: `
		<section class="app-card p-5 sm:p-6" aria-labelledby="device-title">
			<h2 id="device-title" class="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Accounts on this computer' | tr }}</h2>

			@if (device.error(); as problem) {
				<div class="app-alert mt-3" role="alert">
					<span class="material-symbols-outlined text-[20px]" aria-hidden="true">error</span>
					@if (problem === 'node') {
						<p>
							{{ 'Node.js 24 or newer is needed first. Install it, restart this app and try again.' | tr }}
							<a class="theme-focus underline" href="https://nodejs.org/" target="_blank" rel="noopener">nodejs.org</a>
						</p>
					} @else {
						<p class="min-w-0 whitespace-pre-wrap break-words">{{ problem | tr }}</p>
					}
				</div>
			}

			@switch (device.phase()) {
				@case ('looking') {
					<p class="mt-3 text-sm">{{ 'Loading…' | tr }}</p>
				}
				@case ('missing') {
					<p class="mt-3 text-sm">{{ 'Use your ChatGPT, Claude and Grok subscriptions here, several accounts of each. This installs the wawCode device, a small program that runs in the background.' | tr }}</p>
					<button class="mt-4" wbutton icon="download" [loading]="device.busy() === 'install'" (wClick)="device.install()">{{ 'Install the device' | tr }}</button>
				}
				@case ('stopped') {
					<p class="mt-3 text-sm">{{ 'The device is installed but does not run.' | tr }}</p>
					<button class="mt-4" wbutton icon="play_arrow" [loading]="device.busy() === 'start'" (wClick)="device.start()">{{ 'Start' | tr }}</button>
				}
			}

			@if (device.state(); as state) {
				<ul class="mt-4 grid gap-3" role="list">
					@for (account of state.accounts; track account.id) {
						<li class="grid gap-3 rounded-[var(--radius)] border border-[var(--c-border)] p-3">
							<div class="flex flex-wrap items-center gap-2">
								<div class="min-w-0 flex-1">
									<p class="font-semibold text-[var(--c-text-strong)]">{{ account.title }}</p>
									<p class="truncate text-sm">{{ account.email }}{{ account.plan ? ' · ' + account.plan : '' }}</p>
								</div>
								<span class="app-badge" [class.app-badge--success]="account.state === 'ready'" [class.app-badge--warning]="account.state === 'sign_in_again'">{{ labels[account.state] | tr }}</span>
							</div>

							@if (account.error) {
								<p class="break-words text-sm text-red-600" role="alert">{{ account.error }}</p>
							}
							@if (account.previousEmail) {
								<p class="text-sm">{{ 'Another account is signed in now. Before it was' | tr }} {{ account.previousEmail }}.</p>
							}
							@if (account.usage; as usage) {
								<app-usage [usage]="usage" />
							}

							@if (account.login; as login) {
								<div class="grid gap-2 text-sm" role="status">
									<p>
										{{ 'Finish the sign-in in your browser.' | tr }}
										<button class="theme-focus underline" type="button" (click)="device.openPage(login.url)">{{ 'Open the page again' | tr }}</button>
									</p>
									@if (login.code) {
										<p>{{ 'Enter this code on the page:' | tr }} <strong class="mono select-all text-base text-[var(--c-text-strong)]">{{ login.code }}</strong></p>
									}
									@if (login.needsCode) {
										<form class="flex flex-wrap gap-2" (submit)="sendCode($event, account)">
											<input
												class="theme-focus min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-primary)] px-3"
												name="code"
												autocomplete="off"
												[attr.aria-label]="'Code from the page' | tr"
												[placeholder]="'If the page shows a code, paste it here' | tr"
											/>
											<button wbutton type="secondary" [outlined]="true">{{ 'Send' | tr }}</button>
										</form>
									}
									<div>
										<button wbutton type="secondary" [text]="true" (wClick)="device.cancelLogin(account)">{{ 'Cancel' | tr }}</button>
									</div>
								</div>
							} @else {
								@if (account.loginError) {
									<p class="break-words text-sm text-red-600" role="alert">{{ account.loginError }}</p>
								}
								<div class="flex flex-wrap items-center gap-2">
									@switch (account.state) {
										@case ('ready') {
											<button wbutton icon="chat" (wClick)="use.emit(account)">{{ 'Use' | tr }}</button>
											<!-- Grok gives its limits only on its own screen. -->
											@if (account.kind !== 'grok') {
												<button wbutton type="secondary" [text]="true" [loading]="device.busy() === account.id" (wClick)="device.refreshUsage(account)">{{ 'Refresh usage' | tr }}</button>
											}
											<button wbutton type="secondary" [text]="true" (wClick)="device.login(account)">{{ 'Sign in again' | tr }}</button>
											<button wbutton type="secondary" [text]="true" (wClick)="device.logout(account)">{{ 'Sign out' | tr }}</button>
										}
										@case ('signed_out') {
											<button wbutton icon="login" [loading]="device.busy() === account.id" (wClick)="device.login(account)">{{ 'Sign in' | tr }}</button>
										}
										@case ('sign_in_again') {
											<button wbutton icon="login" [loading]="device.busy() === account.id" (wClick)="device.login(account)">{{ 'Sign in again' | tr }}</button>
										}
										@case ('error') {
											<button wbutton type="secondary" [outlined]="true" [loading]="device.busy() === account.id" (wClick)="device.retry(account)">{{ 'Try again' | tr }}</button>
										}
									}
									@if (account.state !== 'installing') {
										<button wbutton type="danger" [text]="true" [isMultipleClicksAllowed]="true" (wClick)="remove(account)">
											{{ (removing() === account.id ? 'Remove with its sessions?' : 'Remove') | tr }}
										</button>
									}
								</div>
							}
						</li>
					} @empty {
						<li class="text-sm">{{ 'No accounts yet. Add one to start.' | tr }}</li>
					}
				</ul>

				<div class="mt-4 flex flex-wrap items-center gap-2">
					<input
						#name
						class="theme-focus min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-primary)] px-3 text-sm"
						maxlength="40"
						autocomplete="off"
						[attr.aria-label]="'Name of the new account' | tr"
						[placeholder]="'Name, such as Work (optional)' | tr"
					/>
					@for (kind of kinds(state); track kind) {
						<button wbutton icon="add" [isMultipleClicksAllowed]="true" [loading]="device.busy() === kind" (wClick)="add(kind, name)">{{ kindLabels[kind] }}</button>
					}
				</div>
				<p class="app-hint mt-2">{{ 'Sign-ins stay on this computer. Claude subscriptions are for your own use. wawCode never switches accounts by itself.' | tr }}</p>

				<h3 class="mt-6 font-semibold text-[var(--c-text-strong)]">{{ 'Your other devices' | tr }}</h3>
				@if (state.linked; as linked) {
					<p class="mt-2 text-sm">{{ 'These agents are available on your other devices as' | tr }} {{ linked.email }}.</p>
					@if (state.relayError) {
						<p class="mt-1 text-sm text-red-600" role="alert">{{ state.relayError }}</p>
					}
					<label class="mt-1 flex min-h-11 items-center gap-3 text-sm">
						<input type="checkbox" class="h-5 w-5" [checked]="state.allowRemoteApprovals" (change)="device.setRemoteApprovals($any($event.target).checked)" />
						<span>{{ 'Also let them approve actions that change files or run commands' | tr }}</span>
					</label>
					<button wbutton type="secondary" [text]="true" [loading]="device.busy() === 'link'" (wClick)="device.unlink()">{{ 'Disconnect' | tr }}</button>
				} @else {
					<p class="mt-2 text-sm">{{ 'Connect this device to your account to use it from your phone or another computer, also when this app is closed.' | tr }}</p>
					@if (state.linkError) {
						<p class="mt-1 text-sm text-red-600" role="alert">{{ state.linkError }}</p>
					}
					<button class="mt-3" wbutton type="secondary" icon="link" [outlined]="true" [isMultipleClicksAllowed]="true" (wClick)="device.link()">{{ 'Connect to my account' | tr }}</button>
				}

				<h3 class="mt-6 font-semibold text-[var(--c-text-strong)]">{{ 'Local models by Web Art Work' | tr }}</h3>
				@if (!state.models.running) {
					<p class="mt-2 text-sm">{{ 'They need Ollama. Install it under Agents and models on this computer.' | tr }}</p>
				}
				@if (state.models.computer; as computer) {
					<p class="mt-2 text-sm">
						{{ 'This computer' | tr }}: {{ computer.memoryGb }} GB {{ 'of memory' | tr }}, {{ computer.cores }} {{ 'processor cores' | tr }},
						@if (computer.card; as card) {
							{{ card.name }} ({{ card.memoryGb }} GB).
						} @else {
							{{ 'no graphics card found' | tr }}.
						}
						@if (!state.models.suggested) {
							{{ 'No model runs well on it.' | tr }}
						}
					</p>
				} @else {
					<!-- Before device 0.5.0. -->
					<p class="mt-2 text-sm">{{ 'This device is an older version and cannot suggest a model. Choose one below that fits, or update the device in a terminal:' | tr }}</p>
					<p class="mt-1 break-words text-sm"><code>npm install -g &#64;wawjs/waw-code-device&#64;latest</code></p>
					<p class="mt-1 break-words text-sm"><code>waw-code-device setup</code></p>
				}
				<ul class="mt-2 grid gap-2" role="list">
					@for (model of state.models.models; track model.name) {
						<li class="flex flex-wrap items-center gap-2 text-sm">
							<div class="min-w-0 flex-1">
								<p class="text-[var(--c-text-strong)]">
									{{ model.title }} · {{ model.downloadGb }} GB
									@if (model.name === state.models.suggested) {
										<span class="app-badge app-badge--success ml-1">{{ 'Suggested' | tr }}</span>
									}
								</p>
								<p class="app-hint">{{ note(model, state.models) | tr }} {{ model.error ? '' : model.missing?.neededGb }}</p>
							</div>
							@if (model.installed) {
								<span class="app-badge app-badge--success">{{ 'Installed' | tr }}</span>
							} @else if (model.progress) {
								<span class="app-badge" role="status">{{ model.progress.percent }}%</span>
							} @else {
								<button wbutton [type]="model.name === state.models.suggested ? 'primary' : 'secondary'" [outlined]="model.name !== state.models.suggested" [disabled]="!model.fits || !state.models.running" [loading]="device.busy() === model.name" (wClick)="device.installModel(model.name)">{{ 'Install' | tr }}</button>
							}
						</li>
					}
				</ul>
				<p class="app-hint mt-2">{{ 'wawCode uses the best installed model when you choose none.' | tr }}</p>
			}
		</section>
	`,
})
export class DeviceComponent {
	protected readonly device = inject(DeviceService);
	protected readonly labels = STATE_LABELS;
	protected readonly kindLabels = KIND_LABELS;
	protected readonly kinds = accountKinds;
	protected readonly note = modelNote;
	/** The account whose Remove was pressed once; a second press removes it. */
	protected readonly removing = signal('');
	/** Work with this account now. */
	readonly use = output<DeviceAccount>();

	protected async add(kind: AccountKind, name: HTMLInputElement): Promise<void> {
		if (await this.device.addAccount(kind, name.value)) {
			name.value = '';
		}
	}

	protected async sendCode(event: Event, account: DeviceAccount): Promise<void> {
		event.preventDefault();
		const code = new FormData(event.target as HTMLFormElement).get('code');

		if (typeof code === 'string' && code.trim()) {
			await this.device.sendCode(account, code.trim());
		}
	}

	protected async remove(account: DeviceAccount): Promise<void> {
		if (this.removing() !== account.id) {
			this.removing.set(account.id);
			return;
		}

		this.removing.set('');
		await this.device.remove(account);
	}
}
