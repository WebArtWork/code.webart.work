import type { Session } from '@wawjs/ai-client';
import type { AccountKind } from '../device/device.model';

export interface Attachment {
	kind: 'folder' | 'file' | 'image';
	/** The full path on this computer. */
	path: string;
	/** Unique among the attachments of one message. */
	name: string;
	/** A small picture as a data URL. */
	preview?: string;
}

const MARK = '📎 ';
/** The same block as wawCode's src/attachments.ts, always at the end of the message. */
const BLOCK = /\s*<attached>\n(?:- (?:folder|file|image): [^\n]+\n)+<\/attached>\s*$/;

/**
 * The new attachments without the ones already there, with names that tell them apart, also from `waiting`: those of a
 * message that is not out yet.
 */
export function addAttachments(current: readonly Attachment[], added: readonly Attachment[], waiting: readonly Attachment[] = []): Attachment[] {
	const all = [...current];

	for (const item of added) {
		if (all.some((known) => known.path === item.path)) {
			continue;
		}

		let name = item.name;

		for (let n = 2; [...all, ...waiting].some((known) => known.name === name && known.path !== item.path); n++) {
			name = `${item.name} (${n})`;
		}

		all.push({ ...item, name });
	}

	return all;
}

/**
 * The message as it goes out, with one line per attachment, such as "📎 brief.docx". The line is the attachment as the
 * person sees it in the conversation, and it lets a message go out that has nothing else in it.
 */
export function withMarks(text: string, added: readonly Attachment[]): string {
	const lines = added.map((item) => MARK + item.name);

	return [text.replace(/\n+$/, ''), ...lines].filter(Boolean).join('\n') + (lines.length ? '\n' : '');
}

export function withoutMark(text: string, name: string): string {
	return text
		.split('\n')
		.filter((line) => line.trim() !== MARK + name)
		.join('\n');
}

/** Only the person's words. */
export function withoutMarks(text: string): string {
	return text
		.split('\n')
		.filter((line) => !line.trim().startsWith(MARK))
		.join('\n')
		.trim();
}

/** The attachments whose line is in the text. */
export function marked(text: string, items: readonly Attachment[]): Attachment[] {
	const lines = new Set(text.split('\n').map((line) => line.trim()));

	return items.filter((item) => lines.has(MARK + item.name));
}

/** The kind of a file for its card: "PDF", or '' for a name without an extension. */
export function extension(name: string): string {
	return /[^.]\.([a-z0-9]{1,5})(?: \(\d+\))?$/i.exec(name)?.[1]?.toUpperCase() ?? '';
}

/** What the agent gets: the message, then the paths. */
export function withPaths(text: string, items: readonly Attachment[]): string {
	return items.length ? `${text}\n\n<attached>\n${items.map((item) => `- ${item.kind}: ${item.path}\n`).join('')}</attached>` : text;
}

/** A message as the chat shows it, and what was attached to it. */
export interface Sent {
	text: string;
	items: Attachment[];
}

/** What was attached to the messages of a saved session, from their blocks of paths and their lines. */
export function sentOf(session: Session): Sent[] {
	return session.messages
		.filter((message) => message.role === 'user')
		.flatMap((message) => message.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])))
		.map((full) => {
			const text = full.replace(BLOCK, '').trim();
			const names = text.split('\n').filter((line) => line.trim().startsWith(MARK)).map((line) => line.trim().slice(MARK.length));
			const lines = [...(BLOCK.exec(full)?.[0] ?? '').matchAll(/^- (folder|file|image): (.+)$/gm)];

			return {
				text,
				items: lines.map(([, kind, path], i) => ({ kind: kind as Attachment['kind'], path, name: names[i - lines.length + names.length] ?? path.split('/').pop() ?? path })),
			};
		});
}

/** A saved session as the person wrote it: without the block of paths. */
export function withoutPaths(session: Session): Session {
	return {
		...session,
		messages: session.messages.map((message) =>
			message.role === 'user'
				? { ...message, content: message.content.map((part) => (part.type === 'text' ? { ...part, text: part.text.replace(BLOCK, '') } : part)) }
				: message,
		),
	};
}

/** Claude Code opens the paths of a message with its own tools, pictures too, and asks first outside the project. */
export function readsPaths(account: AccountKind | undefined): boolean {
	return !account || account === 'claude';
}

/** Files open only on the computer that runs the agent. */
export function isLocalAgent(url: string): boolean {
	try {
		return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname);
	} catch {
		return false;
	}
}
