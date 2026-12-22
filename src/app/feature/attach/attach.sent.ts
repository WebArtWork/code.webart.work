import { type Attachment, extension, withoutMarks } from './attach.model';

/**
 * Sent messages as in a messenger: the photos and files on top, the text under them. The chat of @wawjs/ai-ngx draws
 * a message as plain text with one line per attachment, so those lines are replaced on the page.
 *
 * @param find The attachments of the n-th message with this text (messages can repeat).
 */
export function showSent(chat: HTMLElement, find: (text: string, n: number) => Promise<Attachment[]> | Attachment[]): void {
	const seen = new Map<string, number>();

	for (const bubble of chat.querySelectorAll<HTMLElement>('.msg-user > .bubble')) {
		const node = [...bubble.childNodes].find((child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim());
		const text = bubble.dataset['sent'] ?? node?.textContent?.trim() ?? '';
		const n = seen.get(text) ?? 0;

		seen.set(text, n + 1);

		if (bubble.dataset['sent'] !== undefined || !node) {
			continue;
		}

		const items = find(text, n);

		if (Array.isArray(items) && !items.length) {
			continue;
		}

		const rest = withoutMarks(text);
		const cards = document.createElement('div');

		bubble.dataset['sent'] = text;
		node.textContent = ` ${rest} `;
		bubble.hidden = !rest;
		cards.className = 'attach-sent';
		bubble.before(cards);

		// Pictures of a saved session are read from the disk first; until then their names show.
		if (Array.isArray(items)) {
			cards.append(...items.map(card));
		} else {
			void items.then((list) => cards.replaceChildren(...list.map(card)));
		}
	}
}

function card(item: Attachment): HTMLElement {
	const element = document.createElement('div');

	element.title = item.path;

	if (item.preview) {
		const image = document.createElement('img');

		image.src = item.preview;
		image.alt = item.name;
		element.className = 'attach-photo';
		element.append(image);

		return element;
	}

	const icon = document.createElement('span');
	const name = document.createElement('span');
	const type = item.kind === 'folder' ? '' : extension(item.name);

	icon.className = 'material-symbols-outlined text-[24px]';
	icon.ariaHidden = 'true';
	icon.textContent = iconOf(item);
	name.className = 'min-w-0 truncate';
	name.textContent = item.name;
	element.className = 'attach-card attach-card--sent';
	element.append(icon, name);

	if (type) {
		const hint = document.createElement('span');

		hint.className = 'app-hint';
		hint.textContent = type;
		element.append(hint);
	}

	return element;
}

export function iconOf(item: Attachment): string {
	return item.kind === 'folder' ? 'folder' : item.kind === 'image' ? 'image' : 'description';
}
