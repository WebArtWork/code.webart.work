import type { Session } from '@wawjs/ai-client';
import { addAttachments, type Attachment, extension, isLocalAgent, marked, readsPaths, sentOf, withMarks, withoutMark, withoutMarks, withoutPaths, withPaths } from './attach.model';

const item = (name: string, path = `C:/a/${name}`, kind: Attachment['kind'] = 'file'): Attachment => ({ kind, path, name });

describe('attachments', () => {
	it('keeps names apart and skips what is already attached', () => {
		const list = addAttachments([item('a.txt')], [item('a.txt'), item('a.txt', 'C:/b/a.txt'), item('a.txt', 'C:/c/a.txt')]);

		expect(list.map((entry) => entry.name)).toEqual(['a.txt', 'a.txt (2)', 'a.txt (3)']);
		expect(addAttachments([], [item('a.txt', 'C:/b/a.txt')], [item('a.txt')])[0].name).toBe('a.txt (2)');
	});

	it('names the type of a file', () => {
		expect(['brief.pdf', 'a.b.docx (2)', 'LICENSE', '.env'].map(extension)).toEqual(['PDF', 'DOCX', '', '']);
	});

	it('shows each attachment as a line of the message that goes out', () => {
		expect(withMarks('', [item('shot.png')])).toBe('📎 shot.png\n');
		const text = withMarks('Look', [item('a.txt'), item('b.txt')]);

		expect(text).toBe('Look\n📎 a.txt\n📎 b.txt\n');
		expect(withoutMark(text, 'a.txt')).toBe('Look\n📎 b.txt\n');
		expect(marked(withoutMark(text, 'a.txt'), [item('a.txt'), item('b.txt')])).toEqual([item('b.txt')]);
	});

	it('sends the paths and hides them again in the saved session', () => {
		const sent = withPaths('Look\n📎 shop', [item('shop', 'C:/work/shop', 'folder')]);

		expect(sent).toBe('Look\n📎 shop\n\n<attached>\n- folder: C:/work/shop\n</attached>');
		expect(withPaths('Hi', [])).toBe('Hi');

		const message = (role: string, text: string) => ({ role, content: [{ type: 'text', text }] });
		const session = { messages: [message('user', sent), message('assistant', sent)] } as unknown as Session;

		expect(withoutPaths(session).messages).toEqual([message('user', 'Look\n📎 shop'), message('assistant', sent)]);
	});

	it('finds the attachments of saved messages', () => {
		const user = (text: string) => ({ role: 'user', content: [{ type: 'text', text }] });
		const items = [item('a.png', 'C:/a/a.png', 'image'), item('a.png (2)', 'C:/b/a.png', 'image')];
		const text = withMarks('Look', items).trim();
		const session = { messages: [user('Hi'), user(withPaths(text, items)), { role: 'assistant', content: [] }] } as unknown as Session;

		expect(sentOf(session)).toEqual([
			{ text: 'Hi', items: [] },
			{ text, items },
		]);
		expect(withoutMarks(text)).toBe('Look');
		expect(withoutMarks('📎 a.png')).toBe('');
	});

	it('goes to wawCode and to Claude accounts only', () => {
		expect([undefined, 'claude' as const, 'codex' as const, 'grok' as const].map(readsPaths)).toEqual([true, true, false, false]);
	});

	it('knows an agent on this computer', () => {
		expect(['http://127.0.0.1:53012', 'http://localhost:1', 'https://a.example', '/agents/x'].map(isLocalAgent)).toEqual([true, true, false, false]);
	});
});
