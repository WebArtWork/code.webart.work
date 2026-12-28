import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { agentError } from '../../shared/agent-error/agent-error';
import { TrPipe } from '../../shared/translate/tr.pipe';
import type { WrongFinding } from './finding.model';
import { cleanNote, NOTE_MAX, notesUrl, versionsToNote } from './note.model';
import { NoteService } from './note.service';

/** Turns repeated mistakes of one Qwen version into a short note, which a person edits and takes to GitHub. */
@Component({
	selector: 'app-note-draft',
	imports: [ButtonDirective, TrPipe],
	template: `
		@for (version of versions(); track version) {
			<section class="app-card mt-4 p-4 text-sm">
				<h2 class="font-semibold text-[var(--c-text-strong)]">{{ 'A note for' | tr }} {{ version }}</h2>
				@if (model() !== version) {
					<p class="mt-2">{{ 'This version was wrong several times in this project. A short note can help it.' | tr }}</p>
					<button class="mt-2" wbutton type="secondary" [outlined]="true" [isMultipleClicksAllowed]="true" [disabled]="busy()" (wClick)="open(version)">{{ 'Draft a note' | tr }}</button>
				} @else {
					<p class="mt-2">{{ 'Select the findings that show the same mistake.' | tr }}</p>
					<ul class="mt-2 grid gap-2" role="list">
						@for (mark of own(); track mark.id) {
							<li>
								<label class="flex min-h-11 min-w-0 items-start gap-2">
									<input class="mt-1 h-5 w-5 shrink-0" type="checkbox" [checked]="selected().has(mark.id)" (change)="toggle(mark.id)" />
									<span class="min-w-0 break-words">{{ mark.text }} <span class="text-[var(--c-text-muted)]">{{ mark.reason }}</span></span>
								</label>
							</li>
						}
					</ul>
					<div class="mt-3 flex flex-wrap gap-2">
						<button wbutton [isMultipleClicksAllowed]="true" [disabled]="busy() || !selected().size" (wClick)="draft()">{{ (busy() ? 'Writing…' : 'Ask this version for a note') | tr }}</button>
						<button wbutton type="secondary" [outlined]="true" [isMultipleClicksAllowed]="true" (wClick)="model.set('')">{{ 'Cancel' | tr }}</button>
					</div>
					@if (problem(); as text) {
						<p class="app-alert mt-3" role="alert">{{ text | tr }}</p>
					}
					<label class="mt-3 grid gap-1">
						{{ 'The note' | tr }}
						<textarea class="theme-focus min-h-20 rounded-[var(--radius)] border border-[var(--c-border)] bg-[var(--c-bg-primary)] p-2" [attr.maxlength]="max" [value]="note()" (input)="note.set($any($event.target).value)"></textarea>
					</label>
					<p class="mt-2">{{ 'The repository is public: no client code, names or private details. Before the pull request is merged, run the exam with and without the note.' | tr }}</p>
					<div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
						<button wbutton type="secondary" [outlined]="true" [isMultipleClicksAllowed]="true" [disabled]="!note().trim()" (wClick)="copy()">{{ (copied() ? 'Copied' : 'Copy') | tr }}</button>
						<a class="theme-focus underline" [href]="url()" target="_blank" rel="noopener">{{ 'Open notes.md on GitHub' | tr }}</a>
					</div>
				}
			</section>
		}
	`,
})
export class NoteDraftComponent {
	readonly marks = input.required<readonly WrongFinding[]>();
	/** The organization of the project; '' for a personal one. */
	readonly orgId = input.required<string>();

	private readonly _notes = inject(NoteService);
	protected readonly max = NOTE_MAX;
	protected readonly versions = computed(() => versionsToNote(this.marks()));
	/** The version whose note is being written. */
	protected readonly model = signal('');
	protected readonly own = computed(() => this.marks().filter((mark) => mark.worker.model === this.model()));
	protected readonly selected = linkedSignal<string, ReadonlySet<string>>({ source: this.model, computation: () => new Set() });
	protected readonly url = computed(() => notesUrl(this.model()));
	protected readonly note = signal('');
	protected readonly busy = signal(false);
	protected readonly copied = signal(false);
	protected readonly problem = signal('');

	protected open(version: string): void {
		this.model.set(version);
		this.note.set('');
		this.problem.set('');
		this.copied.set(false);
	}

	protected toggle(id: string): void {
		this.selected.update((all) => new Set(all.has(id) ? [...all].filter((one) => one !== id) : [...all, id]));
	}

	protected async draft(): Promise<void> {
		const model = this.model();

		this.busy.set(true);
		this.problem.set('');
		this.copied.set(false);

		try {
			const note = await this._notes.draft(
				model,
				this.own().filter((mark) => this.selected().has(mark.id)),
				this.orgId(),
			);

			if (this.model() === model) {
				this.note.set(note);
			}
		} catch (error) {
			console.error(error);
			this.problem.set(agentError(error));
		} finally {
			this.busy.set(false);
		}
	}

	protected async copy(): Promise<void> {
		this.note.set(cleanNote(this.note()));

		try {
			await navigator.clipboard.writeText(this.note());
			this.copied.set(true);
		} catch {
			this.problem.set('Could not copy. Select the text and copy it.');
		}
	}
}
