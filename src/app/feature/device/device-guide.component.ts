import { Component, inject, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { DESKTOP_DOWNLOAD_URL, WINDOWS_DOWNLOAD_URL } from '../relay/relay.model';
import { DeviceService } from './device.service';
import { DEVICE_COMMANDS, type DevicePlace } from './device-guide.model';

/** What a device is and how to add one: for a person without devices, and behind Add a device after that. */
@Component({
	selector: 'app-device-guide',
	imports: [ButtonDirective, RouterLink, TrPipe],
	host: { class: 'block' },
	template: `
		<section class="app-card p-5 sm:p-6" aria-labelledby="guide-title">
			<h2 id="guide-title" class="text-xl font-semibold text-[var(--c-text-strong)]">{{ title() | tr }}</h2>
			<p class="mt-2 text-sm">{{ 'A device is a computer or a server where your agents work. The projects and the sign-ins stay on it, and you use it from here or from your phone.' | tr }}</p>
			<p class="mt-2 text-sm">{{ 'One device can have many agents: several Codex and Claude accounts, and wawCode with an API key or a local model. You choose the agent for each project.' | tr }}</p>

			<h3 class="mt-5 font-semibold text-[var(--c-text-strong)]">{{ 'What do you want to add?' | tr }}</h3>
			<div class="mt-2 flex flex-wrap gap-2">
				@for (item of places; track item.id) {
					<button
						class="theme-interactive theme-focus inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium"
						[class]="place() === item.id ? 'border-[var(--c-accent)] bg-[var(--c-bg-tertiary)] text-[var(--c-text-strong)]' : 'border-[var(--c-border)]'"
						[attr.aria-pressed]="place() === item.id"
						(click)="place.set(item.id)"
						type="button"
					>
						<span class="material-symbols-outlined text-[20px]" aria-hidden="true">{{ item.icon }}</span>
						{{ item.label | tr }}
					</button>
				}
			</div>

			@switch (place()) {
				@case ('computer') {
					@if (desktop) {
						<ol class="guide-steps">
							<li>{{ 'Press Install the device in Settings, Devices. It runs in the background, also when this app is closed.' | tr }}</li>
							<li>{{ 'Add a Codex or Claude account there and sign in.' | tr }}</li>
							<li>{{ 'To use this computer from your phone too, press Connect to my account.' | tr }}</li>
						</ol>
						@if (!inSettings()) {
							<a class="mt-4" wbutton icon="settings" routerLink="/settings/devices" [queryParams]="{ next: next() }">{{ 'Open the device settings' | tr }}</a>
						}
					} @else {
						<ol class="guide-steps">
							<li>{{ 'Install the wawCode app on that computer and sign in with the same Google account.' | tr }}</li>
							<li>{{ 'In the app, open Settings, Devices and press Install the device. It needs Node.js 24 or newer.' | tr }}</li>
							<li>{{ 'Add a Codex or Claude account there and sign in.' | tr }}</li>
							<li>{{ 'Press Connect to my account. The computer then shows up here by itself.' | tr }}</li>
						</ol>
						<div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
							<a wbutton icon="download" [href]="windowsUrl">{{ 'Download for Windows' | tr }}</a>
							<a class="theme-focus text-sm underline" [href]="downloadsUrl" target="_blank" rel="noopener">{{ 'macOS and Linux' | tr }}</a>
						</div>
					}
				}
				@case ('server') {
					<p class="mt-4 text-sm">{{ 'For Ubuntu or Debian. Run these on the server, one after another. The server needs no screen: you sign in from here.' | tr }}</p>
				}
				@case ('terminal') {
					<p class="mt-4 text-sm">{{ 'For Windows, macOS or Linux with Node.js 24 or newer, without the wawCode app. Run these one after another.' | tr }}</p>
				}
			}

			@if (commands[place()]; as list) {
				<ol class="mt-3 grid gap-3" role="list">
					@for (item of list; track item.command) {
						<li>
							<p class="text-sm">{{ $index + 1 }}. {{ item.label | tr }}</p>
							<div class="mt-1 flex items-start gap-1 rounded-xl bg-[var(--c-bg-tertiary)] pl-3">
								<code class="mono min-w-0 flex-1 break-all py-3 text-sm text-[var(--c-text-strong)]">{{ item.command }}</code>
								<button
									class="theme-interactive theme-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
									[attr.aria-label]="((copied() === item.command ? 'Copied' : 'Copy') | tr) + ': ' + item.command"
									(click)="copy(item.command)"
									type="button"
								>
									<span class="material-symbols-outlined text-[20px]" aria-hidden="true">{{ copied() === item.command ? 'check' : 'content_copy' }}</span>
								</button>
							</div>
						</li>
					}
				</ol>
				<p class="app-hint mt-3">{{ 'After the link step the device shows up here by itself. For Claude, use claude instead of codex. Add as many accounts as you need.' | tr }}</p>
			}
		</section>
	`,
	styles: `
		.guide-steps {
			display: grid;
			gap: 0.5rem;
			margin-top: 1rem;
			padding-left: 1.25rem;
			list-style: decimal;
			font-size: 0.875rem;
		}
	`,
})
export class DeviceGuideComponent {
	readonly title = input('Add your first device');
	/** On the devices page itself: no button that leads there. */
	readonly inSettings = input(false);
	/** Where the devices page goes back to. */
	readonly next = input<string>();
	/** The kind of device shown first. */
	readonly first = input<DevicePlace>('computer');

	protected readonly desktop = inject(DeviceService).available;
	protected readonly windowsUrl = WINDOWS_DOWNLOAD_URL;
	protected readonly downloadsUrl = DESKTOP_DOWNLOAD_URL;
	protected readonly commands = DEVICE_COMMANDS;
	protected readonly places: { id: DevicePlace; icon: string; label: string }[] = [
		{ id: 'computer', icon: 'computer', label: this.desktop ? 'This computer' : 'My computer' },
		{ id: 'server', icon: 'dns', label: 'Linux server' },
		{ id: 'terminal', icon: 'terminal', label: 'Only the terminal' },
	];
	protected readonly place = linkedSignal(() => this.first());
	protected readonly copied = signal('');

	protected async copy(command: string): Promise<void> {
		try {
			await navigator.clipboard.writeText(command);
			this.copied.set(command);
		} catch (error) {
			// The command can still be selected by hand.
			console.error(error);
		}
	}
}
