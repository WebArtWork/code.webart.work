import { Component, computed, inject } from '@angular/core';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { ChoiceService } from './choice.service';

/** The model of new sessions of the connected agent. Nothing shows while no agent lists its models. */
@Component({
	selector: 'app-model-select',
	imports: [TrPipe],
	host: { '[class]': "choice.models() ? 'block' : 'hidden'" },
	template: `
		@if (choice.models(); as list) {
			<label class="app-card flex flex-col gap-2 p-5 text-sm sm:p-6">
				<span class="text-lg font-semibold text-[var(--c-text-strong)]">{{ 'Model for new sessions' | tr }}</span>
				<select class="theme-focus min-h-11 rounded-[var(--radius)] border border-[var(--c-border)] bg-[var(--c-bg-primary)] px-3" (change)="pick($event)">
					<option value="" [selected]="!choice.model()">{{ 'Default' | tr }}{{ list.default ? ' (' + list.default + ')' : '' }}</option>
					@for (model of others(); track model.id) {
						<option [value]="model.id" [selected]="choice.model() === model.id">{{ model.id }}</option>
					}
				</select>
			</label>
		}
	`,
})
export class ModelSelectComponent {
	protected readonly choice = inject(ChoiceService);
	/** The models besides the default, which the first option already names. */
	protected readonly others = computed(() => {
		const list = this.choice.models();

		return list ? list.models.filter((model) => model.id !== list.default) : [];
	});

	protected pick(event: Event) {
		this.choice.setModel((event.target as HTMLSelectElement).value);
	}
}
