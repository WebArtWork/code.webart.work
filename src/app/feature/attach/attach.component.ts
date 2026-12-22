import { afterNextRender, Component, DestroyRef, ElementRef, inject, Injector, input, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { extension, withMarks, withoutMark } from './attach.model';
import { iconOf, showSent } from './attach.sent';
import { AttachService } from './attach.service';

const NO_FILE = 'That program gave no file. A photo: copy it there (right click, Copy image) and press Ctrl + V here. A file: download it there first, then drag it.';

/**
 * Telegram drags a photo as a bitmap in memory, and Chromium passes no bitmaps to a page: the drag arrives empty. The
 * same happens with a file that is not downloaded yet. Nothing can be attached then, so the person learns what to do.
 */
const withoutFile = (data: DataTransfer) => !data.types.length;

/**
 * Attachments of the message field: the plus button (files, photos, a folder), Ctrl + U, files dropped on the window
 * and pasted screenshots, each shown as a card above the text. The chat is a component of @wawjs/ai-ngx without a
 * place for them, so the button and the cards move into its message form, and sent messages get theirs on the page.
 */
@Component({
	selector: 'app-attach',
	imports: [ButtonDirective, RouterLink, TrPipe],
	host: {
		'(document:paste)': 'onPaste($event)',
		'(document:click)': 'onOutside($event)',
		'(document:keydown)': 'onKey($event)',
		'(document:dragenter)': 'onDrag($event)',
		'(document:dragover)': 'onDrag($event)',
		'(document:dragleave)': 'onDragLeave($event)',
		'(document:drop)': 'onDrop($event)',
	},
	template: `
		<div #cards class="attach-cards" [hidden]="!attach.items().length && !problem()">
			@for (item of attach.items(); track item.path) {
				<div class="attach-card" [class.attach-card--image]="item.preview" [title]="item.path">
					@if (item.preview; as preview) {
						<img [src]="preview" [alt]="item.name" />
					} @else {
						<span class="material-symbols-outlined text-[24px]" aria-hidden="true">{{ icon(item) }}</span>
						<span class="min-w-0">
							<span class="block truncate">{{ item.name }}</span>
							@if (item.kind !== 'folder' && type(item.name); as type) {
								<span class="app-hint block">{{ type }}</span>
							}
						</span>
					}
					<button class="theme-focus attach-remove" [attr.aria-label]="('Remove' | tr) + ' ' + item.name" (click)="attach.remove(item.name)" type="button">
						<span class="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
					</button>
				</div>
			}
			@if (problem(); as text) {
				<p class="attach-problem" role="alert">
					<span class="material-symbols-outlined text-[20px]" aria-hidden="true">info</span>
					<span class="flex-1">{{ text | tr }}</span>
					<button class="theme-focus rounded-full" [attr.aria-label]="'Close' | tr" (click)="problem.set('')" type="button">
						<span class="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
					</button>
				</p>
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
						<button class="attach-item theme-interactive theme-focus" role="menuitem" (click)="pick('file')" type="button">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true">attach_file</span>
							<span class="flex-1 text-left">{{ 'Add files or photos' | tr }}</span>
							<kbd class="app-hint">Ctrl+U</kbd>
						</button>
						<button class="attach-item theme-interactive theme-focus" role="menuitem" (click)="pick('folder')" type="button">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true">folder</span>
							<span class="flex-1 text-left">{{ 'Add folder' | tr }}</span>
						</button>
					} @else {
						<p class="app-hint px-3 py-1">{{ 'This agent is too old for attachments. Update it first.' | tr }}</p>
						<a class="attach-item theme-interactive theme-focus" role="menuitem" routerLink="/computer">{{ 'This computer' | tr }}</a>
					}
				</div>
			}
		</div>

		<!-- The chat's own button stays off without text; this one takes its place while there is only an attachment. -->
		<span #send class="attach-send" [hidden]="!attach.items().length || typed()">
			<button wbutton size="small" icon="arrow_upward" [disableSubmit]="true" (wClick)="submit()">{{ 'Send' | tr }}</button>
		</span>

		@if (dragging()) {
			<div class="attach-drop" aria-hidden="true">
				<p><span class="material-symbols-outlined text-[24px]">attach_file</span>{{ 'Drop here to attach' | tr }}</p>
			</div>
		}
	`,
})
export class AttachComponent {
	/** The element around the chat, where the message form is. */
	readonly chat = input.required<HTMLElement>();

	protected readonly attach = inject(AttachService);
	protected readonly open = signal(false);
	/** Why something was not attached. */
	protected readonly problem = signal('');
	protected readonly dragging = signal(false);
	/** The field has text. */
	protected readonly typed = signal(false);
	protected readonly type = extension;
	protected readonly icon = iconOf;

	private readonly _injector = inject(Injector);
	private readonly _cards = viewChild.required<ElementRef<HTMLElement>>('cards');
	private readonly _plus = viewChild.required<ElementRef<HTMLElement>>('plus');
	private readonly _send = viewChild.required<ElementRef<HTMLElement>>('send');

	constructor() {
		const destroyed = inject(DestroyRef);

		afterNextRender(() => {
			const chat = this.chat();
			const box = chat.querySelector('.composer-box');

			box?.prepend(this._cards().nativeElement, this._plus().nativeElement);
			box?.querySelector('.composer-actions')?.append(this._send().nativeElement);

			// Captured, so the attachments are in the text before the chat's own handlers send it.
			const onSubmit = (event: Event) => this._prepare(event);
			const onEnter = (event: KeyboardEvent) => {
				if (event.target === this._field() && event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
					this._prepare(event);
				}
			};
			const onInput = () => this.typed.set(!!this._field()?.value.trim());

			chat.addEventListener('submit', onSubmit, true);
			chat.addEventListener('keydown', onEnter, true);
			chat.addEventListener('input', onInput);

			// Before each paint, so the plain lines never show.
			const sent = () => showSent(chat, (text, n) => this.attach.sent(text, n));
			const observer = new MutationObserver(sent);

			observer.observe(chat.querySelector('ai-chat') ?? chat, { childList: true, subtree: true });
			sent();
			destroyed.onDestroy(() => {
				observer.disconnect();
				chat.removeEventListener('submit', onSubmit, true);
				chat.removeEventListener('keydown', onEnter, true);
				chat.removeEventListener('input', onInput);
			});
		});
	}

	protected async pick(kind: 'folder' | 'file' | 'paste'): Promise<void> {
		await this._adding(this.attach.pick(kind));
	}

	protected submit(): void {
		this._field()?.form?.requestSubmit();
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

		if (this._ready()) {
			void this.pick('paste');
		}
	}

	protected onKey(event: KeyboardEvent): void {
		if (event.key === 'Escape') {
			this.close();
		} else if (event.code === 'KeyU' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
			// The code of the key: with a Ukrainian layout its letter is another one.
			event.preventDefault();

			if (this._ready()) {
				void this.pick('file');
			}
		}
	}

	protected onDrag(event: DragEvent): void {
		if (!event.dataTransfer || !(event.dataTransfer.types.includes('Files') || withoutFile(event.dataTransfer))) {
			return;
		}

		event.preventDefault();
		event.dataTransfer.dropEffect = 'copy';
		this.dragging.set(true);
	}

	protected onDragLeave(event: DragEvent): void {
		// Without a related element the pointer left the window.
		if (!event.relatedTarget) {
			this.dragging.set(false);
		}
	}

	protected onDrop(event: DragEvent): void {
		this.dragging.set(false);

		if (event.dataTransfer && withoutFile(event.dataTransfer)) {
			event.preventDefault();
			this.problem.set(NO_FILE);

			return;
		}

		if (!event.dataTransfer?.types.includes('Files')) {
			return;
		}

		event.preventDefault();

		if (event.dataTransfer.files.length && this._ready()) {
			void this._adding(this.attach.dropped());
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

	/** An agent that is too old gets the menu, which says so. */
	private _ready(): boolean {
		const ready = this.attach.supported();

		this.open.set(!ready);

		return ready;
	}

	private async _adding(added: Promise<void>): Promise<void> {
		this.open.set(false);
		this.problem.set('');

		try {
			await added;
			this._field()?.focus();
		} catch {
			this.problem.set('Could not attach this. Try again.');
		}
	}

	/** Puts the attachments into the text that is about to be sent, and back into cards when the chat did not send it. */
	private _prepare(event: Event): void {
		const items = this.attach.take();
		const empty = !this._field()?.value.trim();

		if (!items.length) {
			return;
		}

		this._write((text) => withMarks(text, items));
		// The chat empties its field when it took the message, and the page shows that only after the next render.
		const check = () => {
			if (this._field()?.value) {
				this._write((text) => items.reduce((left, item) => withoutMark(left, item.name), text).trimEnd());
				this.attach.giveBack(items);
			}

			this.typed.set(!!this._field()?.value.trim());
		};

		const rendered = (then: () => void) => afterNextRender(() => setTimeout(then), { injector: this._injector });

		if (empty) {
			// From empty to the attachments and back within one render the page would not notice, and keep the text.
			event.preventDefault();
			event.stopPropagation();
			rendered(() => {
				this.submit();
				rendered(check);
			});
		} else {
			rendered(check);
		}
	}

	private _field(): HTMLTextAreaElement | null {
		return this.chat().querySelector<HTMLTextAreaElement>('.composer-input');
	}

	/** Changes the message as if it was typed, so the chat's own form follows. */
	private _write(change: (text: string) => string): void {
		const field = this._field();

		if (!field) {
			return;
		}

		field.value = change(field.value);
		field.dispatchEvent(new Event('input', { bubbles: true }));
	}
}
