import { afterNextRender, Component, computed, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { type Attachment, withMarks, withoutMark } from './attach.model';
import { AttachService } from './attach.service';

/**
 * The plus button of the message field: attach a folder, a file or a photo, or paste a screenshot. The chat is a
 * component of @wawjs/ai-ngx without a place for it, so the button and the chips move into its message form.
 */
@Component({
	selector: 'app-attach',
	imports: [RouterLink, TrPipe],
	host: {
		'(document:paste)': 'onPaste($event)',
		'(document:click)': 'onOutside($event)',
		'(document:keydown.escape)': 'close()',
	},
	template: `
		<div #chips class="attach-chips" [hidden]="!attach.items().length && !error()">
			@for (item of attach.items(); track item.path) {
				<span class="attach-chip" [title]="item.path">
					@if (item.preview; as preview) {
						<img [src]="preview" alt="" />
					} @else {
						<span class="material-symbols-outlined text-[20px]" aria-hidden="true">{{ icon(item) }}</span>
					}
					<span class="truncate">{{ item.name }}</span>
					<button class="theme-focus attach-remove" [attr.aria-label]="('Remove' | tr) + ' ' + item.name" (click)="remove(item)" type="button">
						<span class="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
					</button>
				</span>
			}
			@if (error()) {
				<span class="app-hint" role="alert">{{ 'Could not attach this. Try again.' | tr }}</span>
			}
		</div>

		<div #plus class="attach-plus">
			<button
				class="theme-interactive theme-focus attach-button"
				[attr.aria-label]="'Attach' | tr"
				[attr.aria-expanded]="open()"
				aria-haspopup="menu"
				(click)="open.set(!open())"
				type="button"
			>
				<span class="material-symbols-outlined text-[24px]" aria-hidden="true">add</span>
			</button>
			@if (open()) {
				<div class="attach-menu" role="menu">
					@if (attach.supported()) {
						@for (choice of choices; track choice.kind) {
							<button class="attach-item theme-interactive theme-focus" role="menuitem" (click)="pick(choice.kind)" type="button">
								<span class="material-symbols-outlined text-[20px]" aria-hidden="true">{{ choice.icon }}</span>
								{{ choice.title | tr }}
							</button>
						}
						<p class="app-hint px-3 py-1">{{ 'Ctrl + V adds a screenshot.' | tr }}</p>
					} @else {
						<p class="app-hint px-3 py-1">{{ 'This agent is too old for attachments. Update it first.' | tr }}</p>
						<a class="attach-item theme-interactive theme-focus" role="menuitem" routerLink="/computer">{{ 'This computer' | tr }}</a>
					}
				</div>
			}
		</div>
	`,
})
export class AttachComponent {
	/** The element around the chat, where the message form is. */
	readonly chat = input.required<HTMLElement>();

	protected readonly attach = inject(AttachService);
	protected readonly open = signal(false);
	protected readonly error = signal(false);
	protected readonly choices = [
		{ kind: 'folder', icon: 'create_new_folder', title: 'Folder' },
		{ kind: 'file', icon: 'description', title: 'File or document' },
		{ kind: 'image', icon: 'image', title: 'Photo' },
	] as const;

	private readonly _chips = viewChild.required<ElementRef<HTMLElement>>('chips');
	private readonly _plus = viewChild.required<ElementRef<HTMLElement>>('plus');
	private readonly _field = computed(() => this.chat().querySelector<HTMLTextAreaElement>('.composer-input'));

	constructor() {
		afterNextRender(() => {
			const box = this.chat().querySelector('.composer-box');

			box?.before(this._chips().nativeElement);
			box?.prepend(this._plus().nativeElement);
		});
	}

	protected icon(item: Attachment): string {
		return item.kind === 'folder' ? 'folder' : item.kind === 'image' ? 'image' : 'description';
	}

	protected async pick(kind: Attachment['kind'] | 'paste'): Promise<void> {
		this.open.set(false);
		this.error.set(false);

		try {
			const added = await this.attach.pick(kind);

			if (added.length) {
				this._write((text) => withMarks(text, added));
			}
		} catch {
			this.error.set(true);
		}
	}

	protected remove(item: Attachment): void {
		this.attach.remove(item.name);
		this._write((text) => withoutMark(text, item.name));
	}

	/** A picture or a copied file. Copied text stays text, also from programs that add a picture of it. */
	protected onPaste(event: ClipboardEvent): void {
		const data = event.clipboardData;
		const target = event.target as HTMLElement | null;
		const elsewhere = target !== this._field() && !!target?.closest('input, textarea, [contenteditable]');

		if (elsewhere || !data?.types.includes('Files') || data.types.includes('text/plain')) {
			return;
		}

		event.preventDefault();

		if (this.attach.supported()) {
			void this.pick('paste');
		} else {
			this.open.set(true);
		}
	}

	protected onOutside(event: MouseEvent): void {
		if (!this._plus().nativeElement.contains(event.target as Node)) {
			this.close();
		}
	}

	protected close(): void {
		this.open.set(false);
	}

	/** Changes the message as if it was typed, so the chat's own form follows. */
	private _write(change: (text: string) => string): void {
		const field = this._field();

		if (!field) {
			return;
		}

		field.value = change(field.value);
		field.dispatchEvent(new Event('input', { bubbles: true }));
		field.focus();
		field.setSelectionRange(field.value.length, field.value.length);
	}
}
