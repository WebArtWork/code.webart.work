import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createdSession, MessageRefused, messageTaken } from './relay.answer';
import type { LogEntry, RelayCommand } from './relay.model';

/** One command whose status the test changes. */
function command() {
	let tell: (command: RelayCommand | null) => void = () => undefined;
	let log: (entries: LogEntry[]) => void = () => undefined;
	const stop = vi.fn();
	const stopLog = vi.fn();

	return {
		stop,
		stopLog,
		store: {
			watchCommand: async (_device: string, _id: string, onChange: (command: RelayCommand | null) => void) => ((tell = onChange), stop),
			watchLog: async (_device: string, _session: string, onChange: (entries: LogEntry[]) => void) => ((log = onChange), stopLog),
		},
		logs: (...types: string[]) => log(types.map((type, n) => ({ id: `${n}`, n, kind: type === 'user' ? 'user' : 'event', type }))),
		is: (change: Partial<RelayCommand> | null) => tell(change && ({ id: 'c', type: 'message', status: 'pending', ...change } as RelayCommand)),
	};
}

describe('the answer to a command', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it('is a refusal when the agent of the device is gone', async () => {
		const { store, is, logs, stop, stopLog } = command();
		const taken = expect(messageTaken(store, 'd', 's', 'c')).rejects.toThrow(MessageRefused);

		is({ status: 'running' });
		await vi.advanceTimersByTimeAsync(20_000);
		logs('user', 'error', 'done');
		is({ status: 'error', error: 'fetch failed' });
		await taken;
		expect(stop).toHaveBeenCalledOnce();
		expect(stopLog).toHaveBeenCalledOnce();
	});

	it('is yes when the agent has begun to answer', async () => {
		const { store, is, logs } = command();
		const taken = messageTaken(store, 'd', 's', 'c');

		is({ status: 'running' });
		await vi.advanceTimersByTimeAsync(1);
		logs('user', 'message_start');
		await expect(taken).resolves.toBeUndefined();
	});

	it('is yes when the command failed after the agent had worked, also when asked later', async () => {
		const { store, is, logs } = command();
		const taken = messageTaken(store, 'd', 's', 'c');

		is({ status: 'error', error: 'The log was not saved' });
		await vi.advanceTimersByTimeAsync(1);
		logs('user', 'message_start', 'error', 'done');
		await expect(taken).resolves.toBeUndefined();
	});

	it('is a refusal when the command is gone and the agent never answered', async () => {
		const { store, is, logs } = command();
		const taken = expect(messageTaken(store, 'd', 's', 'c')).rejects.toThrow(MessageRefused);

		is(null);
		await vi.advanceTimersByTimeAsync(1);
		logs();
		await taken;
	});

	it('is not a refusal while the message still waits', async () => {
		const { store, is } = command();
		const late = messageTaken(store, 'd', 's', 'c').catch((error: unknown) => error);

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
