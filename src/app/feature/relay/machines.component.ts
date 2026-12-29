import { Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { parseUsage } from '../device/device.model';
import { UsageComponent } from '../device/usage.component';
import { ReviewService } from '../review/review.service';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { agentLabel } from './model-label';
import type { Machine, RelaySessionInfo } from './relay.model';
import { RelayRemoteService } from './relay.remote.service';

/** The devices linked to the account, each with all its agents and their limits. */
@Component({
	selector: 'app-machines',
	imports: [ButtonDirective, RouterLink, TrPipe, UsageComponent],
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
							<p class="font-medium text-[var(--c-text-strong)]">{{ agent.label || ('Agent' | tr) }}</p>
							@if (agent.limits; as limits) {
								<app-usage class="mt-2 block" [usage]="limits" />
							}
							@if (withSessions()) {
								<button class="theme-interactive theme-focus mt-1 inline-flex min-h-11 items-center text-sm underline" type="button" [attr.aria-expanded]="open() === agent.id" (click)="toggle(agent.id)">
									{{ 'Sessions' | tr }}
								</button>
								@if (open() === agent.id) {
									<ul class="grid gap-1" role="list">
										@for (session of listed(); track session.id) {
											<li>
												<a class="theme-interactive theme-focus flex min-h-11 items-center rounded-xl px-2 text-sm" [routerLink]="['/remote', agent.id, session.id]">{{ session.title || session.id }}</a>
											</li>
										} @empty {
											<li class="text-sm">{{ 'No sessions yet.' | tr }}</li>
										}
									</ul>
								}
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

	/** Each agent can open its list of sessions, also those of no project. */
	readonly withSessions = input(false);
	/** The agent whose sessions show. */
	protected readonly open = signal('');
	protected readonly sessions = signal<RelaySessionInfo[]>([]);
	private _stop: (() => void) | null = null;
	private readonly _reviews = inject(ReviewService);
	/** A review's own session is not a conversation, so it is left out. */
	protected readonly listed = computed(() => this.sessions().filter((session) => !this._reviews.sessionIds().has(session.id)));

	protected readonly machines = computed(() =>
		this._remote.machines().map((machine) => ({ ...machine, agents: machine.agents.map((agent) => ({ ...agent, label: agentLabel(agent.agentName, agent.model), limits: parseUsage(agent.usage) })) })),
	);
	/** The device whose Remove was pressed once; a second press removes it. */
	protected readonly removing = signal('');
	protected readonly failed = signal('');

	constructor() {
		inject(DestroyRef).onDestroy(() => this._close());
	}

	protected toggle(agentId: string): void {
		const opening = this.open() !== agentId;

		this._close();

		if (!opening) {
			return;
		}

		this.open.set(agentId);
		void this._remote
			.store()
			.watchSessions(agentId, (list) => this.open() === agentId && this.sessions.set(list), console.error)
			.then((stop) => {
				if (this.open() === agentId && !this._stop) {
					this._stop = stop;
				} else {
					stop();
				}
			}, console.error);
	}

	private _close(): void {
		this._stop?.();
		this._stop = null;
		this.open.set('');
		this.sessions.set([]);
	}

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
