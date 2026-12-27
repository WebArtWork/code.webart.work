import { Component, input, output } from '@angular/core';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { ISSUE_STATE_LABELS, ISSUE_STATES, toIssueState, type IssueState } from './issue-state.utils';

/** The steps of an issue with the one it is on, and a way to move it by hand. */
@Component({
	selector: 'app-issue-progress',
	imports: [TrPipe],
	host: { class: 'app-card block p-4' },
	template: `
		<ol class="flex flex-wrap gap-2 text-xs" [attr.aria-label]="'Progress' | tr">
			@for (step of states; track step; let index = $index) {
				<li
					class="rounded-full border border-[var(--c-border)] px-3 py-1"
					[class.font-semibold]="step === state()"
					[class.text-[var(--c-accent)]]="step === state()"
					[class.border-[var(--c-accent)]]="step === state()"
					[class.text-[var(--c-text-muted)]]="index > states.indexOf(state())"
					[attr.aria-current]="step === state() ? 'step' : null"
				>
					{{ labels[step] | tr }}
				</li>
			}
		</ol>
		<label class="mt-3 flex flex-wrap items-center gap-2 text-sm">
			{{ 'State' | tr }}
			<select class="theme-focus min-h-11 rounded-[var(--radius)] border border-[var(--c-border)] bg-[var(--c-bg-primary)] px-3" (change)="pick($event)">
				@for (step of states; track step) {
					<option [value]="step" [selected]="step === state()">{{ labels[step] | tr }}</option>
				}
			</select>
		</label>
	`,
})
export class IssueProgressComponent {
	readonly state = input.required<IssueState>();
	readonly moved = output<IssueState>();

	protected readonly states = ISSUE_STATES;
	protected readonly labels = ISSUE_STATE_LABELS;

	protected pick(event: Event) {
		this.moved.emit(toIssueState((event.target as HTMLSelectElement).value));
	}
}
