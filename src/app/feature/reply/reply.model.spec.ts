import { type Block, type Inline, parseInline, parseReply } from './reply.model';

const flat = (items: Inline[]): string => items.map((item) => ('items' in item ? flat(item.items) : item.text)).join('');
const text = (value: string): Inline => ({ kind: 'text', text: value });

describe('parseInline', () => {
	it('turns the marks into bold, italic and code', () => {
		expect(parseInline('**Планування:** стіни, `docs/` і *план*')).toEqual([
			{ kind: 'bold', items: [text('Планування:')] },
			text(' стіни, '),
			{ kind: 'code', text: 'docs/' },
			text(' і '),
			{ kind: 'italic', items: [text('план')] },
		]);
		expect(parseInline('**`a` b**')).toEqual([{ kind: 'bold', items: [{ kind: 'code', text: 'a' }, text(' b')] }]);
	});

	it('leaves other stars and underscores alone', () => {
		for (const plain of ['2 * 3 * 4', '2**3', 'my_file_name', 'моя_назва_файлу', '__init__.py'.slice(2), 'a ** b', '**не закрито']) {
			expect(parseInline(plain)).toEqual([text(plain)]);
		}

		expect(parseInline('`**a**`')).toEqual([{ kind: 'code', text: '**a**' }]);
	});

	it('links only web addresses', () => {
		expect(parseInline('Відкрийте http://localhost:8124.')).toEqual([
			text('Відкрийте '),
			{ kind: 'link', url: 'http://localhost:8124', items: [text('http://localhost:8124')] },
			text('.'),
		]);
		expect(parseInline('[docs](https://a.b/c)')).toEqual([{ kind: 'link', url: 'https://a.b/c', items: [text('docs')] }]);
		expect(parseInline('[x](javascript:alert(1))')[0]).toEqual(expect.objectContaining({ kind: 'text' }));
		expect(parseInline('[cart.js](src/cart.js)')).toEqual([text('cart.js')]);
	});
});

describe('parseReply', () => {
	const kinds = (blocks: Block[]) => blocks.map((block) => block.kind);

	it('reads a list right under its title, and the text after it', () => {
		const blocks = parseReply('**Що є:**\n- **Один:** перший\nдалі\n- другий\n\nКінець.');

		expect(kinds(blocks)).toEqual(['paragraph', 'list', 'paragraph']);
		expect(blocks[1].kind === 'list' && blocks[1].list.map((item) => flat(item.items))).toEqual(['Один: перший\nдалі', 'другий']);
	});

	it('keeps nested lists and code inside their item, and the numbers', () => {
		const [list] = parseReply('3. Перше\n   - а\n   - б\n\n4. Друге\n   ```sh\n   npm test\n   ```');

		if (list.kind !== 'list') {
			throw new Error('not a list');
		}

		expect([list.ordered, list.start, list.list.length]).toEqual([true, 3, 2]);
		expect(kinds(list.list[0].children)).toEqual(['list']);
		expect(list.list[1].children).toEqual([{ kind: 'code', text: 'npm test' }]);
	});

	it('keeps code as it is, also while the block is still being written', () => {
		expect(parseReply('```ts\n# **a**\n\n  b\n```\nx')).toEqual([
			{ kind: 'code', text: '# **a**\n\n  b' },
			{ kind: 'paragraph', items: [text('x')] },
		]);
		expect(parseReply('```\nconst a')).toEqual([{ kind: 'code', text: 'const a' }]);
	});

	it('reads headings, lines, quotes and tables', () => {
		const blocks = parseReply('## Назва\n---\n> цитата\n\n| a | b |\n|---|:-:|\n| 1 | `x` |\nпісля');

		expect(kinds(blocks)).toEqual(['heading', 'line', 'quote', 'table', 'paragraph']);
		expect(blocks[3]).toEqual({ kind: 'table', head: [[text('a')], [text('b')]], rows: [[[text('1')], [{ kind: 'code', text: 'x' }]]] });
	});

	it('ends on any text, also cut at every place', () => {
		const long = '# A\n- **b** `c`\n  1. d\n\n| a | b |\n|--|--|\n| 1 |\n> q\n```\nz\n```\n* * *\n-\n1.\n\t- x\n - y\n    text\n';

		for (let i = 0; i <= long.length; i++) {
			expect(Array.isArray(parseReply(long.slice(0, i)))).toBe(true);
		}
	});
});
