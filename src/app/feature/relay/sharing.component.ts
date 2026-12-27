import { Component, inject } from '@angular/core';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { RelayHostService } from './relay.host.service';

/**
 * Sharing of the desktop app's own agent with the account's other devices: it is on by default, so
 * this is where it is turned off and where their approvals are allowed.
 */
@Component({
	selector: 'app-sharing',
	imports: [TrPipe],
	template: `
		<section class="app-card p-5 sm:p-6" aria-labelledby="sharing-title">
			<h2 id="sharing-title" class="text-lg font-semibold text-[var(--c-text-strong)]">{{ 'Sharing this computer' | tr }}</h2>

			<label class="mt-3 flex flex-col gap-1 text-sm">
				<span>{{ 'Device name' | tr }}</span>
				<input
					class="theme-focus min-h-11 rounded-xl border border-[var(--c-border)] bg-transparent px-3"
					[value]="host.deviceName()"
					(change)="host.setDeviceName($any($event.target).value)"
					maxlength="80"
				/>
			</label>

			<label class="mt-3 flex min-h-11 items-center gap-3 text-sm">
				<input type="checkbox" class="h-5 w-5" [checked]="host.sharing()" (change)="host.setSharing($any($event.target).checked)" />
				<span>{{ 'Let my other devices use the agent connected here' | tr }}</span>
			</label>

			<label class="mt-1 flex min-h-11 items-center gap-3 text-sm">
				<input type="checkbox" class="h-5 w-5" [checked]="host.allowRemoteApprovals()" (change)="host.setAllowRemoteApprovals($any($event.target).checked)" />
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
		</section>
	`,
})
export class SharingComponent {
	protected readonly host = inject(RelayHostService);
}
