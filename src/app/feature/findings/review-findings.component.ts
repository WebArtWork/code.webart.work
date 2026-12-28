import { Component, computed, input, linkedSignal, signal } from '@angular/core';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { TrPipe } from '../../shared/translate/tr.pipe';
import type { Review } from '../review/review.model';
import { markOf, parseFindings, REASON_MAX, savedFinding, type Finding, type WrongFinding } from './finding.model';
import type { Findings } from './findings';

/** wawCode's review as rows. A person can mark a row as wrong; nobody else decides that, not another LLM either. */
@Component({
	selector: 'app-review-findings',
	imports: [ButtonDirective, TrPipe],
	template: `
		@if (parsed().rest; as text) {
			<p class="mt-3 whitespace-pre-wrap break-words text-sm">{{ text }}</p>
		}
		<ul class="mt-3 grid gap-2 empty:hidden" role="list">
			@for (row of rows(); track $index) {
				<li class="min-w-0 rounded-xl border border-[var(--c-border)] p-3 text-sm">
					<p class="mono break-all text-xs text-[var(--c-text-muted)]">{{ row.finding.path }}{{ row.finding.line ? ':' + row.finding.line : '' }}</p>
					<p class="mt-1 break-words" [class.line-through]="row.mark">{{ row.finding.text }}</p>
					@if (row.mark; as mark) {
						<p class="mt-2 break-words"><span class="app-badge app-badge--warning">{{ 'Wrong finding' | tr }}</span> {{ mark.reason }}</p>
						<button class="theme-focus mt-1 min-h-11 underline" (click)="store().remove(mark.id)" type="button">{{ 'It was right after all' | tr }}</button>
					} @else if (open() === $index) {
						<label class="mt-2 grid gap-1">
							{{ 'Why is it wrong? Use your own words.' | tr }}
							<textarea class="theme-focus min-h-20 rounded-[var(--radius)] border border-[var(--c-border)] bg-[var(--c-bg-primary)] p-2" [attr.maxlength]="max" [value]="reason()" (input)="reason.set($any($event.target).value)"></textarea>
						</label>
						<div class="mt-2 flex flex-wrap gap-2">
							<button wbutton size="small" [isMultipleClicksAllowed]="true" [disabled]="!reason().trim() || saving()" (wClick)="save(row.finding)">{{ 'Save' | tr }}</button>
							<button wbutton size="small" type="secondary" [outlined]="true" [isMultipleClicksAllowed]="true" (wClick)="open.set(-1)">{{ 'Cancel' | tr }}</button>
						</div>
					} @else if (review().worker && store().marks()) {
						<button class="theme-focus mt-1 min-h-11 underline" (click)="ask($index)" type="button">{{ 'Wrong finding' | tr }}</button>
					}
				</li>
			}
		</ul>
		@if (parsed().findings.length && store().error()) {
			<p class="app-alert mt-2" role="alert">{{ store().error() | tr }}</p>
		}
	`,
})
export class ReviewFindingsComponent {
	readonly review = input.required<Review>();
	readonly pullUrl = input.required<string>();
	readonly store = input.required<Findings>();

	protected readonly max = REASON_MAX;
	protected readonly parsed = computed(() => parseFindings(this.review().text));
	protected readonly rows = computed<{ finding: Finding; mark?: WrongFinding }[]>(() => {
		const { worker } = this.review();
		const marks = this.store().marks() ?? [];

		return this.parsed().findings.map((finding) => ({ finding, mark: worker && markOf(marks, this.pullUrl(), worker, finding) }));
	});
	/** The row that asks for a reason; closed when another review is shown. */
	protected readonly open = linkedSignal({ source: () => this.review().text + this.pullUrl(), computation: () => -1 });
	protected readonly reason = signal('');
	protected readonly saving = signal(false);

	protected ask(index: number): void {
		this.reason.set('');
		this.open.set(index);
	}

	protected async save(finding: Finding): Promise<void> {
		const { worker } = this.review();
		const asked = this.open();

		if (!worker || this.saving()) {
			return;
		}

		this.saving.set(true);

		const saved = await this.store().add({ ...savedFinding(finding), worker, pullUrl: this.pullUrl(), reason: this.reason().trim() });

		this.saving.set(false);

		if (saved && this.open() === asked) {
			this.open.set(-1);
		}
	}
}
