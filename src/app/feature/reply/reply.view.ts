import { Directive, effect, ElementRef, inject, input } from '@angular/core';
import { type Block, type Inline, parseReply } from './reply.model';

const TAGS = { bold: 'strong', italic: 'em', strike: 's' } as const;

function inline(doc: Document, items: Inline[]): Node[] {
	return items.map((item) => {
		if (item.kind === 'text') {
			return doc.createTextNode(item.text);
		}

		if (item.kind === 'code') {
			return element(doc, 'code', [doc.createTextNode(item.text)]);
		}

		if (item.kind === 'link') {
			const link = element(doc, 'a', inline(doc, item.items));

			link.href = item.url;
			link.target = '_blank';
			link.rel = 'noopener noreferrer';

			return link;
		}

		return element(doc, TAGS[item.kind], inline(doc, item.items));
	});
}

function element<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, children: Node[]): HTMLElementTagNameMap[K] {
	const node = doc.createElement(tag);

	node.append(...children);

	return node;
}

function block(doc: Document, item: Block): HTMLElement {
	switch (item.kind) {
		case 'heading': {
			const node = element(doc, 'p', inline(doc, item.items));

			node.className = 'reply-heading';
			node.setAttribute('role', 'heading');
			node.setAttribute('aria-level', '3');

			return node;
		}
		case 'paragraph':
			return element(doc, 'p', inline(doc, item.items));
		case 'code':
			return element(doc, 'pre', [element(doc, 'code', [doc.createTextNode(item.text)])]);
		case 'quote':
			return element(doc, 'blockquote', item.blocks.map((inner) => block(doc, inner)));
		case 'line':
			return doc.createElement('hr');
		case 'list': {
			const node = element(
				doc,
				item.ordered ? 'ol' : 'ul',
				item.list.map((entry) => element(doc, 'li', [...inline(doc, entry.items), ...entry.children.map((inner) => block(doc, inner))])),
			);

			if (item.ordered && item.start !== 1) {
				node.setAttribute('start', String(item.start));
			}

			return node;
		}
		case 'table': {
			const row = (tag: 'th' | 'td', cells: Inline[][]) => element(doc, 'tr', cells.map((cell) => element(doc, tag, inline(doc, cell))));
			const box = element(doc, 'div', [
				element(doc, 'table', [element(doc, 'thead', [row('th', item.head)]), element(doc, 'tbody', item.rows.map((cells) => row('td', cells)))]),
			]);

			box.className = 'reply-table';

			return box;
		}
	}
}

const drawn = new WeakMap<HTMLElement, string[]>();

/** Draws a reply. While it is being written only the blocks that changed are drawn again, so a selection above stays. */
export function drawReply(view: HTMLElement, text: string): void {
	const blocks = parseReply(text);
	const keys = blocks.map((item) => JSON.stringify(item));
	const before = drawn.get(view) ?? [];
	let same = 0;

	while (same < keys.length && keys[same] === before[same]) {
		same++;
	}

	while (view.childNodes.length > same) {
		view.lastChild!.remove();
	}

	view.append(...blocks.slice(same).map((item) => block(view.ownerDocument, item)));
	drawn.set(view, keys);
}

/**
 * The chat of @wawjs/ai-ngx shows a reply as plain text, with the asterisks and hashes of Markdown. The drawn reply goes
 * beside that text, which stays in the page for the chat to update and is hidden in styles.scss.
 */
export function showReplies(root: HTMLElement): () => void {
	const shown = new WeakMap<Element, string>();
	const show = () => {
		for (const reply of root.querySelectorAll<HTMLElement>('ai-chat .msg-agent > .reply')) {
			const text = reply.textContent?.trim() ?? '';
			let view = reply.nextElementSibling as HTMLElement | null;

			if (!view) {
				view = root.ownerDocument.createElement('div');
				view.className = 'reply-view';
				reply.after(view);
			}

			// Drawing is a change of the page too, so the same text ends here.
			if (shown.get(view) !== text) {
				shown.set(view, text);
				drawReply(view, text);
			}
		}
	};
	const observer = new MutationObserver(show);

	observer.observe(root, { childList: true, characterData: true, subtree: true });
	show();

	return () => observer.disconnect();
}

/** The same for a reply the app shows itself: <div [appReply]="text"></div>. */
@Directive({ selector: '[appReply]', host: { class: 'reply-view' } })
export class ReplyDirective {
	readonly appReply = input.required<string>();

	constructor() {
		const view = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

		effect(() => drawReply(view, this.appReply()));
	}
}
