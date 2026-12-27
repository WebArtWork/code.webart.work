import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { MachinesComponent } from './machines.component';
import { RelayRemoteService } from './relay.remote.service';

/** The account's own devices, as a section of a page: the list and the way to add one. */
@Component({
	selector: 'app-devices-section',
	imports: [ButtonDirective, MachinesComponent, RouterLink, TrPipe],
	host: { class: 'grid gap-3' },
	template: `
		<h2 class="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]">{{ 'Devices' | tr }}</h2>
		@if (remote.error()) {
			<p class="app-alert" role="alert">{{ remote.error() | tr }}</p>
		} @else if (remote.devices() === null) {
			<p class="text-sm">{{ 'Loading…' | tr }}</p>
		} @else if (!remote.machines().length) {
			<p class="text-sm">{{ 'No devices linked yet.' | tr }}</p>
		}
		<app-machines />
		<div>
			<a wbutton type="secondary" icon="add" [outlined]="true" routerLink="/devices" [queryParams]="query()">{{ 'Add a device' | tr }}</a>
		</div>
	`,
})
export class DevicesSectionComponent {
	/** The page the devices page goes back to after a device is chosen there. */
	readonly next = input('');

	protected readonly remote = inject(RelayRemoteService);
	protected readonly query = computed(() => ({ next: this.next() || null }));
}
