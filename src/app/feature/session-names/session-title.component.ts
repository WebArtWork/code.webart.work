import { Component, computed, effect, type ElementRef, inject, input, signal, untracked, viewChild } from '@angular/core';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { SESSION_NAME_MAX } from '../projects/account-projects.utils';
import { SessionNamesService } from './session-names.service';

/** The name of the open session with its agent below, and a pencil that renames it in place. */
@Component({
	selector: 'app-session-title',
	imports: [TrPipe],
	host: { class: 'flex min-w-0 flex-1 items-center gap-1' },
	template: `
		@if (editing()) {
			<form class="flex min-w-0 flex-1 items-center gap-1" (submit)="save($event, field.value)">
				<input
					#field
					class="theme-focus min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-primary)] px-3 text-sm text-[var(--c-text)]"
					autocomplete="off"
					[attr.maxlength]="max"
					[value]="shown()"
					[attr.aria-label]="'Name of the session' | tr"
					(keydown.escape)="editing.set(false)"
				/>
				<button class="theme-interactive theme-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" [disabled]="saving()" [attr.aria-label]="'Save' | tr" type="submit">
					<span class="material-symbols-outlined text-[20px]" aria-hidden="true">check</span>
				</button>
			</form>
		} @else {
			<div class="min-w-0">
				<h1 class="truncate text-sm font-semibold text-[var(--c-text-strong)]">{{ shown() || ('Untitled session' | tr) }}</h1>
				@if (agent()) {
					<p class="truncate text-xs text-[var(--c-text-muted)]">{{ agent() }}</p>
				}
				@if (failed()) {
					<p class="text-xs text-red-600" role="alert">{{ 'The name was not saved. Try again.' | tr }}</p>
				}
			</div>
			@if (names.canRename(sessionId())) {
				<button class="theme-interactive theme-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" [attr.aria-label]="'Rename' | tr" (click)="edit()" type="button">
					<span class="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>
				</button>
			}
		}
	`,
})
export class SessionTitleComponent {
	readonly sessionId = input.required<string>();
	/** What the agent calls it, until a person names it. */
	readonly title = input('');
	readonly agent = input('');

	protected readonly names = inject(SessionNamesService);
	protected readonly max = SESSION_NAME_MAX;
	protected readonly editing = signal(false);
	protected readonly saving = signal(false);
	protected readonly failed = signal(false);
	protected readonly shown = computed(() => this.names.name(this.sessionId()) || this.title());
	private readonly _field = viewChild<ElementRef<HTMLInputElement>>('field');

	constructor() {
		// The page stays when another session is opened.
		effect(() => {
			this.sessionId();
			untracked(() => {
				this.editing.set(false);
				this.failed.set(false);
			});
		});
		effect(() => this._field()?.nativeElement.select());
	}

	protected edit(): void {
		this.failed.set(false);
		this.editing.set(true);
	}

	protected async save(event: Event, text: string): Promise<void> {
		event.preventDefault();

		const id = this.sessionId();

		if (!text.trim() || text.trim() === this.shown()) {
			this.editing.set(false);
			return;
		}

		this.saving.set(true);

		const saved = await this.names.rename(id, text).then(
			() => true,
			(error: unknown) => {
				console.error(error);

				return false;
			},
		);

		this.saving.set(false);

		if (this.sessionId() === id) {
			this.failed.set(!saved);
			this.editing.set(false);
		}
	}
}
