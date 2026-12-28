import { afterEach, describe, expect, it, vi } from 'vitest';
import { FirstMessageService } from './first-message.service';

/** A chat with a field, as far as the service touches it. */
function chat() {
	const sent: string[] = [];
	const field = { value: '', disabled: false, dispatchEvent: () => true, form: { requestSubmit: () => sent.push(field.value) } };

	return { sent, field, host: { querySelector: () => field } as unknown as HTMLElement };
}

afterEach(() => vi.unstubAllGlobals());

describe('the first message of a session', () => {
	it('survives a reload', async () => {
		const saved = new Map<string, string>();
		const { host, sent } = chat();

		vi.stubGlobal('localStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value), removeItem: (key: string) => saved.delete(key) });
		new FirstMessageService().hold('a', 'Do it');
		await new FirstMessageService().send('a', host, () => true);
		await new FirstMessageService().send('a', host, () => true);
		expect(sent).toEqual(['Do it']);
	});

	it('is not sent again when another tab has sent it', async () => {
		const saved = new Map<string, string>();
		const { host, sent } = chat();
		const [one, other] = [new FirstMessageService(), new FirstMessageService()];

		vi.stubGlobal('localStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value), removeItem: (key: string) => saved.delete(key) });
		one.hold('a', 'Do it');
		await other.send('a', host, () => true);
		await one.send('a', host, () => true);
		expect(sent).toEqual(['Do it']);
	});

	it('is sent once', async () => {
		const { host, sent } = chat();
		const first = new FirstMessageService();

		first.hold('a', 'Do it');
		await Promise.all([first.send('a', host, () => true), first.send('a', host, () => true)]);
		await first.send('a', host, () => true);
		expect(sent).toEqual(['Do it']);
	});

	it('never goes to another session, and waits for its own', async () => {
		const { host, sent, field } = chat();
		const first = new FirstMessageService();
		let looks = 0;

		first.hold('a', 'Do it');
		// The person opens another session after the text was written.
		await first.send('a', host, () => ++looks < 2);
		expect([sent, field.value]).toEqual([[], '']);
		await first.send('a', host, () => true);
		expect(sent).toEqual(['Do it']);
	});
});
