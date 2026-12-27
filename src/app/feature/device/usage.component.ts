import { Component, inject, input } from '@angular/core';
import { LanguageService } from '@wawjs/ngx-translate';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { resetLabel, windowLabel, type Usage, type UsageWindow } from './device.model';

/** How much of each limit of a subscription is used, and when it starts again. */
@Component({
	selector: 'app-usage',
	imports: [TrPipe],
	template: `
		<div class="grid gap-2">
			@for (window of usage().windows; track window.id) {
				<div class="text-sm">
					<div class="flex flex-wrap justify-between gap-x-3">
						<span class="text-[var(--c-text-strong)]">{{ label(window.id) | tr }}</span>
						<span>
							{{ window.usedPercent }}% {{ 'used' | tr }}
							@if (resets(window); as when) {
								· {{ 'resets' | tr }} {{ when }}
							}
						</span>
					</div>
					<div
						class="mt-1 h-2 overflow-hidden rounded-full bg-[var(--c-bg-tertiary)]"
						role="progressbar"
						aria-valuemin="0"
						aria-valuemax="100"
						[attr.aria-valuenow]="window.usedPercent"
						[attr.aria-label]="label(window.id) | tr"
					>
						<div class="h-full rounded-full" [class]="window.usedPercent >= 90 ? 'bg-red-600' : 'bg-[var(--c-accent)]'" [style.width.%]="window.usedPercent"></div>
					</div>
				</div>
			}
			@if (usage().limited) {
				<p class="text-sm text-red-600">{{ 'The limit is reached. Choose another account or wait for the reset.' | tr }}</p>
			}
		</div>
	`,
})
export class UsageComponent {
	readonly usage = input.required<Usage>();
	private readonly _languages = inject(LanguageService);
	protected readonly label = windowLabel;

	protected resets(window: UsageWindow): string {
		return resetLabel(window, this._languages.language());
	}
}
