import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ItemState } from '../../feature/github/github.api';
import { TrPipe } from '../../shared/translate/tr.pipe';

const STATE_LABELS: Record<ItemState, string> = { open: 'Opened', draft: 'Draft', merged: 'Merged', closed: 'Closed' };

/** The frame of a pull request or an issue in the project's second column; its content scrolls below the header. */
@Component({
	selector: 'app-github-column',
	imports: [RouterLink, TrPipe],
	host: { class: 'flex min-h-0 min-w-0 flex-1 flex-col' },
	template: `
		<header class="flex shrink-0 items-center gap-1 border-b border-[var(--c-border)] px-4 py-2">
			<p class="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--c-text-strong)]">{{ name() }}</p>
			<button class="column-icon theme-interactive theme-focus" [disabled]="loading()" [attr.aria-label]="'Refresh' | tr" (click)="refresh.emit()" type="button">
				<span class="material-symbols-outlined text-[20px]" [class.animate-spin]="loading()" aria-hidden="true">refresh</span>
			</button>
			<a class="column-icon theme-interactive theme-focus" [href]="url()" target="_blank" rel="noopener" [attr.aria-label]="'Open on GitHub' | tr">
				<span class="material-symbols-outlined text-[20px]" aria-hidden="true">open_in_new</span>
			</a>
			<!-- Back to the project alone; a narrow screen has its own link above. -->
			<a class="column-icon theme-interactive theme-focus max-lg:hidden" routerLink="../../../.." [attr.aria-label]="'Close' | tr">
				<span class="material-symbols-outlined text-[22px]" aria-hidden="true">close</span>
			</a>
		</header>
		<div class="min-h-0 flex-1 overflow-y-auto px-4 py-6">
			@if (error()) {
				<p class="app-alert" role="alert">{{ error() | tr }}</p>
			} @else if (title()) {
				<h1 class="break-words text-xl font-semibold text-[var(--c-text-strong)]">{{ title() }}</h1>
				<p class="mt-2 flex flex-wrap items-center gap-2 text-sm text-[var(--c-text-muted)]">
					<span class="app-badge" [class.app-badge--success]="state() === 'open' || state() === 'merged'">{{ labels[state()] | tr }}</span>
					<span>{{ author() }}</span>
					<time [attr.datetime]="createdAt()">{{ createdAt().slice(0, 10) }}</time>
				</p>
				<ng-content />
			} @else {
				<p class="text-sm">{{ 'Loading…' | tr }}</p>
			}
		</div>
	`,
	styles: `
		.column-icon {
			display: inline-flex;
			flex-shrink: 0;
			align-items: center;
			justify-content: center;
			width: 2.5rem;
			height: 2.5rem;
			border-radius: 0.75rem;
			color: var(--c-text);
		}
		.column-icon:hover {
			background: var(--c-bg-tertiary);
		}
		@media (max-width: 1023.98px) {
			.column-icon {
				width: 2.75rem;
				height: 2.75rem;
			}
			.column-icon.max-lg\\:hidden {
				display: none;
			}
		}
	`,
})
export class GithubColumnComponent {
	/** "owner/name #1". */
	readonly name = input.required<string>();
	readonly url = input.required<string>();
	readonly loading = input(false);
	readonly error = input('');
	/** Empty until GitHub has answered. */
	readonly title = input('');
	readonly state = input<ItemState>('open');
	readonly author = input('');
	readonly createdAt = input('');
	readonly refresh = output();

	protected readonly labels = STATE_LABELS;
}
