import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ua from './ua.json';

/** Every file under a folder, recursively. */
function files(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
	);
}

/** U+2014, written as a code so this file does not contain it. */
const EM_DASH = String.fromCharCode(0x2014);
const root = join(__dirname, '..');
const sources = files(join(root, 'app')).filter(
	(file) => /\.(ts|html)$/.test(file) && !file.endsWith('.spec.ts'),
);

/** The English source strings the app translates (the ai-ngx components bring their own). */
export function sourceStrings(): Set<string> {
	const found = new Set<string>();

	for (const file of sources) {
		const text = readFileSync(file, 'utf8');
		const add = (value: string) => {
			// Route titles are SEO text, written in Ukrainian already.
			if (!/[Ѐ-ӿ]/.test(value)) found.add(value.replace(/\s+/g, ' ').trim());
		};

		// <tag translate>Text</tag>, also when the formatter wraps it as translate\n>Text</tag
		for (const match of text.matchAll(/\stranslate\s*>\s*([^<{]+?)\s*<\//g)) add(match[1]);
		// {{ 'Text' | tr }}
		for (const match of text.matchAll(/\{\{\s*'((?:[^'\\]|\\.)+)'\s*\|\s*tr\s*\}\}/g)) {
			add(match[1].replace(/\\'/g, "'"));
		}
		for (const match of text.matchAll(/translate\('([^']+)'\)/g)) add(match[1]);
		// Landing points ({ title, text }), form messages and errors set on signals.
		for (const match of text.matchAll(/\b(?:title|text|message): '([^']+)'/g)) add(match[1]);
		for (const match of text.matchAll(/\.set\(\s*'([A-Z][^']+)'/g)) add(match[1]);
		for (const match of text.matchAll(/\slabel="([^"]+)"/g)) add(match[1]);
		for (const match of text.matchAll(/\?\s*'([A-Z][^']+)'\s*:\s*'([A-Z][^']+)'/g)) {
			add(match[1]);
			add(match[2]);
		}
	}

	return found;
}

describe('translations', () => {
	const translations = ua as Record<string, string>;

	it('every string the app translates has Ukrainian', () => {
		const strings = sourceStrings();

		expect(strings.size).toBeGreaterThan(60);
		expect([...strings].filter((text) => !translations[text])).toEqual([]);
	});

	it('no text uses the em dash', () => {
		for (const [key, value] of Object.entries(translations)) {
			expect(`${key}${value}`).not.toContain(EM_DASH);
		}
		for (const file of [...sources, ...files(join(root, 'data'))]) {
			expect(readFileSync(file, 'utf8')).not.toContain(EM_DASH);
		}
	});
});
