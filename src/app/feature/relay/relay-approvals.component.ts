import { Component, inject } from '@angular/core';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { RelayHostService } from './relay.host.service';

/** Shown at the computer that runs the agent when a prompt from another device needs an answer. */
@Component({
	selector: 'app-relay-approvals',
	imports: [TrPipe],
	template: `
		@if (host.pending().length) {
			<div class="fixed inset-x-3 bottom-3 z-[60] mx-auto flex max-w-xl flex-col gap-2" role="alert">
				@for (item of host.pending(); track item.callId) {
					<div
						class="rounded-2xl border border-[var(--c-border)] bg-[var(--c-bg-primary)] p-4 shadow-[var(--shadow-md)]"
					>
						<p class="text-sm font-semibold text-[var(--c-text-strong)]">
							{{ 'A prompt from another device needs your approval' | tr }}
						</p>
						<p class="mt-1 break-words text-sm text-[var(--c-text)]">
							{{ item.tool }}: {{ item.summary }}
						</p>
						<div class="mt-3 flex flex-wrap gap-2">
							<button
								class="theme-interactive theme-focus min-h-11 rounded-full bg-[var(--c-accent)] px-4 text-sm font-medium text-white"
								(click)="host.resolve(item.callId, 'approve')"
								type="button"
							>
								{{ 'Allow' | tr }}
							</button>
							<button
								class="theme-interactive theme-focus min-h-11 rounded-full border border-[var(--c-border)] px-4 text-sm font-medium text-[var(--c-text)]"
								(click)="host.resolve(item.callId, 'deny')"
								type="button"
							>
								{{ 'Deny' | tr }}
							</button>
						</div>
					</div>
				}
			</div>
		}
	`,
})
export class RelayApprovalsComponent {
	protected readonly host = inject(RelayHostService);
}
