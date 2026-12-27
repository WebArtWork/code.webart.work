import { Component, computed, inject, signal } from '@angular/core';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { parseUsage } from '../device/device.model';
import { UsageComponent } from '../device/usage.component';
import { TrPipe } from '../../shared/translate/tr.pipe';
import type { Machine } from './relay.model';
import { RelayRemoteService } from './relay.remote.service';

/** The devices linked to the account, each with all its agents and their limits. */
@Component({
	selector: 'app-machines',
	imports: [ButtonDirective, TrPipe, UsageComponent],
	host: { '[class]': "machines().length ? 'grid gap-4' : 'hidden'" },
	template: `
		@for (machine of machines(); track machine.id) {
			<section class="app-card p-5 sm:p-6" [attr.aria-label]="machine.name">
				<div class="flex flex-wrap items-center gap-2">
					<span class="material-symbols-outlined text-[22px] text-[var(--c-text-muted)]" aria-hidden="true">devices</span>
					<h2 class="min-w-0 flex-1 truncate text-lg font-semibold text-[var(--c-text-strong)]">{{ machine.name }}</h2>
					<span class="app-badge" [class.app-badge--success]="machine.online">{{ (machine.online ? 'Online' : 'Offline') | tr }}</span>
				</div>
				<ul class="mt-3 grid gap-3" role="list">
					@for (agent of machine.agents; track agent.id) {
						<li class="rounded-[var(--radius)] border border-[var(--c-border)] p-3">
							<p class="font-medium text-[var(--c-text-strong)]">{{ agent.agentName || ('Agent' | tr) }}</p>
							@if (agent.limits; as limits) {
								<app-usage class="mt-2 block" [usage]="limits" />
							}
						</li>
					}
				</ul>
				@if (failed() === machine.id) {
					<p class="mt-2 text-sm text-red-600" role="alert">{{ 'Could not remove it. Try again.' | tr }}</p>
				}
				<button class="mt-3" wbutton type="danger" [text]="true" [isMultipleClicksAllowed]="true" (wClick)="remove(machine)">
					{{ (removing() === machine.id ? 'Remove the device from your account?' : 'Remove') | tr }}
				</button>
			</section>
		}
	`,
})
export class MachinesComponent {
	private readonly _remote = inject(RelayRemoteService);

	protected readonly machines = computed(() =>
		this._remote.machines().map((machine) => ({ ...machine, agents: machine.agents.map((agent) => ({ ...agent, limits: parseUsage(agent.usage) })) })),
	);
	/** The device whose Remove was pressed once; a second press removes it. */
	protected readonly removing = signal('');
	protected readonly failed = signal('');

	protected async remove(machine: Machine): Promise<void> {
		this.failed.set('');

		if (this.removing() !== machine.id) {
			this.removing.set(machine.id);
			return;
		}

		this.removing.set('');

		try {
			await Promise.all(machine.agents.map((agent) => this._remote.store().removeDevice(agent.id)));
		} catch (error) {
			console.error(error);
			this.failed.set(machine.id);
		}
	}
}
