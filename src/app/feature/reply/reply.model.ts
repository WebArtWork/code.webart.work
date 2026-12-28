/** The Markdown that agents write, as plain data: the page builds elements from it and never HTML from the text. */
export type Inline =
	| { kind: 'text'; text: string }
	| { kind: 'code'; text: string }
	| { kind: 'bold' | 'italic' | 'strike'; items: Inline[] }
	| { kind: 'link'; url: string; items: Inline[] };

export interface ListItem {
	items: Inline[];
	children: Block[];
}

export type Block =
	| { kind: 'heading' | 'paragraph'; items: Inline[] }
	| { kind: 'code'; text: string }
	| { kind: 'quote'; blocks: Block[] }
	| { kind: 'list'; ordered: boolean; start: number; list: ListItem[] }
	| { kind: 'table'; head: Inline[][]; rows: Inline[][][] }
	| { kind: 'line' };

const INLINE = new RegExp(
	[
		/\\(?<escaped>[*_`~|\\])/u,
		/(?<ticks>`+)(?<code>[^`]|[^`][\s\S]*?[^`])\k<ticks>(?!`)/u,
		/\*\*(?=\S)(?<bold>[\s\S]*?\S)\*\*(?!\*)/u,
		/(?<![\p{L}\p{N}_])__(?=\S)(?<bold2>[\s\S]*?\S)__(?![\p{L}\p{N}_])/u,
		/~~(?=\S)(?<strike>[\s\S]*?\S)~~/u,
		/(?<![\p{L}\p{N}*])\*(?=[^\s*])(?<italic>[^*\n]*[^\s*])\*(?![\p{L}\p{N}*])/u,
		/(?<![\p{L}\p{N}_])_(?=[^\s_])(?<italic2>[^_\n]*[^\s_])_(?![\p{L}\p{N}_])/u,
		/!?\[(?<label>[^\]\n]+)\]\((?<target>[^)\s]+)\)/u,
		/(?<url>https?:\/\/[^\s<>)\]*`]+)/u,
	]
		.map((part) => part.source)
		.join('|'),
	'gu',
);

const isWeb = (url: string) => /^https?:\/\//i.test(url);

export function parseInline(text: string): Inline[] {
	const out: Inline[] = [];
	const plain = (part: string) => {
		const last = out.at(-1);

		if (last?.kind === 'text') {
			last.text += part;
		} else if (part) {
			out.push({ kind: 'text', text: part });
		}
	};
	let at = 0;

	for (const match of text.matchAll(INLINE)) {
		const g = match.groups!;
		const bold = g['bold'] ?? g['bold2'];
		const italic = g['italic'] ?? g['italic2'];

		plain(text.slice(at, match.index));

		if (g['escaped']) {
			plain(g['escaped']);
		} else if (g['code'] !== undefined) {
			out.push({ kind: 'code', text: g['code'] });
		} else if (bold !== undefined) {
			out.push({ kind: 'bold', items: parseInline(bold) });
		} else if (g['strike'] !== undefined) {
			out.push({ kind: 'strike', items: parseInline(g['strike']) });
		} else if (italic !== undefined) {
			out.push({ kind: 'italic', items: parseInline(italic) });
		} else if (g['label'] !== undefined) {
			const target = g['target'];

			// A path to a file opens nothing in the app: its label is enough.
			if (isWeb(target)) {
				out.push({ kind: 'link', url: target, items: [{ kind: 'text', text: g['label'] }] });
			} else {
				parseInline(g['label']).forEach((item) => (item.kind === 'text' ? plain(item.text) : out.push(item)));
			}
		} else {
			// The full stop after an address belongs to the sentence.
			const url = g['url'].replace(/[.,;:!?'"]+$/, '');

			out.push({ kind: 'link', url, items: [{ kind: 'text', text: url }] });
			plain(match[0].slice(url.length));
		}

		at = match.index + match[0].length;
	}

	plain(text.slice(at));

	return out;
}

const FENCE = /^\s*(`{3,}|~{3,})/;
const HEADING = /^ {0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const ITEM = /^(\s*)(?:([-*+•])|(\d{1,9})[.)])\s+(.*)$/;
const QUOTE = /^ {0,3}>\s?/;
const DIVIDER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

const indentOf = (line: string) => /^\s*/.exec(line)![0].replace(/\t/g, '    ').length;
const isTable = (lines: string[], i: number) => lines[i].includes('|') && !!lines[i + 1]?.includes('|') && DIVIDER.test(lines[i + 1]);
const cells = (line: string) =>
	line
		.trim()
		.replace(/^\||(?<!\\)\|$/g, '')
		.split(/(?<!\\)\|/)
		.map((cell) => parseInline(cell.trim()));

export function parseReply(text: string): Block[] {
	return parseLines(text.replace(/\r\n?/g, '\n').split('\n'));
}

function parseLines(lines: string[]): Block[] {
	const blocks: Block[] = [];
	let i = 0;

	while (i < lines.length) {
		const line = lines[i];
		const fence = FENCE.exec(line)?.[1];
		const heading = HEADING.exec(line);

		if (!line.trim()) {
			i++;
		} else if (fence) {
			const indent = indentOf(line);
			const code: string[] = [];

			for (i++; i < lines.length && !(lines[i].trim().startsWith(fence) && !lines[i].trim().slice(fence.length).trim()); i++) {
				code.push(lines[i].slice(Math.min(indent, /^\s*/.exec(lines[i])![0].length)));
			}

			i++;
			blocks.push({ kind: 'code', text: code.join('\n') });
		} else if (heading) {
			blocks.push({ kind: 'heading', items: parseInline(heading[1]) });
			i++;
		} else if (RULE.test(line)) {
			blocks.push({ kind: 'line' });
			i++;
		} else if (QUOTE.test(line)) {
			const quoted: string[] = [];

			for (; i < lines.length && QUOTE.test(lines[i]); i++) {
				quoted.push(lines[i].replace(QUOTE, ''));
			}

			blocks.push({ kind: 'quote', blocks: parseLines(quoted) });
		} else if (isTable(lines, i)) {
			const head = cells(line);
			const rows: Inline[][][] = [];

			for (i += 2; i < lines.length && lines[i].includes('|'); i++) {
				rows.push(cells(lines[i]));
			}

			blocks.push({ kind: 'table', head, rows });
		} else if (ITEM.test(line)) {
			i = parseList(lines, i, blocks);
		} else {
			const paragraph = [line.trim()];

			for (i++; i < lines.length && lines[i].trim() && !startsBlock(lines, i); i++) {
				paragraph.push(lines[i].trim());
			}

			blocks.push({ kind: 'paragraph', items: parseInline(paragraph.join('\n')) });
		}
	}

	return blocks;
}

function startsBlock(lines: string[], i: number): boolean {
	return [FENCE, HEADING, RULE, QUOTE, ITEM].some((pattern) => pattern.test(lines[i])) || isTable(lines, i);
}

function parseList(lines: string[], from: number, blocks: Block[]): number {
	const first = ITEM.exec(lines[from])!;
	const indent = indentOf(lines[from]);
	const ordered = first[3] !== undefined;
	const list: ListItem[] = [];
	let i = from;

	while (i < lines.length) {
		const item = RULE.test(lines[i]) ? null : ITEM.exec(lines[i]);

		if (!item || indentOf(lines[i]) > indent + 1 || indentOf(lines[i]) < indent || (item[3] !== undefined) !== ordered) {
			break;
		}

		const text = [item[4]];
		const inner: string[] = [];

		for (i++; i < lines.length; i++) {
			const line = lines[i];

			if (!line.trim()) {
				// An empty line stays in the list when the list goes on after it.
				const next = lines.slice(i).find((other) => other.trim());

				if (next === undefined || indentOf(next) <= indent) {
					break;
				}

				inner.push('');
			} else if (indentOf(line) > indent + 1) {
				inner.push(line);
			} else if (!inner.length && !startsBlock(lines, i)) {
				text.push(line.trim());
			} else {
				break;
			}
		}

		// The first lines under the marker are its text, the rest are lists and code of their own.
		while (inner.length && inner[0].trim() && !startsBlock(inner, 0)) {
			text.push(inner.shift()!.trim());
		}

		list.push({ items: parseInline(text.join('\n')), children: parseLines(inner) });

		const next = lines.findIndex((line, n) => n >= i && !!line.trim());

		if (next > i && ITEM.test(lines[next]) && Math.abs(indentOf(lines[next]) - indent) <= 1) {
			i = next;
		}
	}

	blocks.push({ kind: 'list', ordered, start: ordered ? Number(first[3]) : 1, list });

	return i;
}
