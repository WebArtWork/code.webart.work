import { formatSize, pickModel, readChoices } from './choice.utils';

const list = {
	schemaVersion: '0.2',
	provider: 'ollama',
	default: 'auto',
	models: [{ id: 'auto' }, { id: 'qwen3:8b', sizeBytes: 5 }],
};

describe('model choice', () => {
	it('keeps a saved model while the agent offers it', () => {
		expect(pickModel('qwen3:8b', list)).toBe('qwen3:8b');
		expect(pickModel('gone:1b', list)).toBe('');
		expect(pickModel(undefined, list)).toBe('');
	});

	it('holds the saved model while the list loads', () => {
		expect(pickModel('qwen3:8b', null)).toBe('qwen3:8b');
	});

	it('reads only string choices', () => {
		const store = new Map<string, string>([['k', JSON.stringify({ a: 'm1', b: 3, c: 'm2' })]]);
		const previous = globalThis.localStorage;
		Object.defineProperty(globalThis, 'localStorage', {
			configurable: true,
			value: { getItem: (key: string) => store.get(key) ?? null },
		});
		try {
			expect(readChoices('k')).toEqual({ a: 'm1', c: 'm2' });
			expect(readChoices('missing')).toEqual({});
			store.set('bad', '{not json');
			expect(readChoices('bad')).toEqual({});
		} finally {
			Object.defineProperty(globalThis, 'localStorage', {
				configurable: true,
				value: previous,
			});
		}
	});

	it('formats download sizes', () => {
		expect(formatSize(0)).toBe('');
		expect(formatSize(5 * 1024 ** 3)).toBe('5.0 GB');
		expect(formatSize(300 * 1024 ** 2)).toBe('300 MB');
	});
});
