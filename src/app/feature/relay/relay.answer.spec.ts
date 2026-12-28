import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createdSession, MessageRefused, messageTaken } from './relay.answer';
import type { RelayCommand } from './relay.model';

/** One command whose status the test changes. */
function command() {
	let tell: (command: RelayCommand | null) => void = () => undefined;
	const stop = vi.fn();

	return {
		stop,
		store: { watchCommand: async (_device: string, _id: string, onChange: (command: RelayCommand | null) => void) => ((tell = onChange), stop) },
		is: (change: Partial<RelayCommand> | null) => tell(change && ({ id: 'c', type: 'message', status: 'pending', ...change } as RelayCommand)),
	};
}

describe('the answer to a command', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it('is a refusal when the agent of the device is gone', async () => {
		const { store, is, stop } = command();
		const taken = expect(messageTaken(store, 'd', 'c')).rejects.toThrow(MessageRefused);

		is({ status: 'running' });
		await vi.advanceTimersByTimeAsync(500);
		is({ status: 'error', error: 'fetch failed' });
		await taken;
		expect(stop).toHaveBeenCalledOnce();
	});

	it('is yes for a message that goes on running', async () => {
		const { store, is } = command();
		const taken = messageTaken(store, 'd', 'c');

		is({ status: 'running' });
		await vi.advanceTimersByTimeAsync(2_000);
		await expect(taken).resolves.toBeUndefined();
	});

	it('is not a refusal while the message still waits', async () => {
		const { store, is } = command();
		const late = messageTaken(store, 'd', 'c').catch((error: unknown) => error);

		is({});
		await vi.advanceTimersByTimeAsync(30_000);
		expect(await late).toBeInstanceOf(Error);
		expect(await late).not.toBeInstanceOf(MessageRefused);
	});

	it('is the id of a new session', async () => {
		const { store, is } = command();
		const id = createdSession(store, 'd', 'c');

		is({ status: 'done', resultSessionId: 's1' });
		await expect(id).resolves.toBe('s1');
	});
});
