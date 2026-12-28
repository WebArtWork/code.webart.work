import type { RelayCommand } from './relay.model';
import type { RelayStore, Unsubscribe } from './relay.store';

/** How long a device may take to answer. */
const ANSWER_MS = 30_000;
/** A message that still runs after this long has reached the agent. */
const TAKEN_MS = 2_000;

/** The device or its agent did not take the message: it can be sent again. */
export class MessageRefused extends Error {}

type Check<T> = (command: RelayCommand | null, resolve: (value: T) => void, reject: (error: unknown) => void) => void;

/** Follows a command until `check` has settled it. */
function answer<T>(store: Pick<RelayStore, 'watchCommand'>, deviceId: string, id: string, check: Check<T>): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		let stop: Unsubscribe | undefined;
		let ended = false;
		const end = () => {
			ended = true;
			clearTimeout(timer);
			stop?.();
		};
		const done = (value: T) => {
			end();
			resolve(value);
		};
		const fail = (error: unknown) => {
			end();
			reject(error);
		};
		const timer = setTimeout(() => fail(new Error('The device did not answer.')), ANSWER_MS);

		store
			.watchCommand(deviceId, id, (command) => void (ended || check(command, done, fail)), fail)
			.then((unsubscribe) => {
				stop = unsubscribe;

				if (ended) {
					unsubscribe();
				}
			}, fail);
	});
}

/** The id of the session that a `createSession` command made. */
export const createdSession = (store: Pick<RelayStore, 'watchCommand'>, deviceId: string, id: string): Promise<string> =>
	answer<string>(store, deviceId, id, (command, resolve, reject) => {
		if (command?.status === 'done' && command.resultSessionId) {
			resolve(command.resultSessionId);
		} else if (command?.status === 'error') {
			reject(new Error(command.error ?? 'Failed.'));
		}
	});

/**
 * Resolves when the agent of the device has taken a message. A device says "running" before it asks its agent, and
 * an agent that is gone fails at once, so a message counts when it still runs a moment later.
 */
export function messageTaken(store: Pick<RelayStore, 'watchCommand'>, deviceId: string, id: string): Promise<void> {
	let taken: ReturnType<typeof setTimeout> | undefined;

	return answer<void>(store, deviceId, id, (command, resolve, reject) => {
		if (!command || command.status === 'error') {
			reject(new MessageRefused(command?.error || 'The device could not run it.'));
		} else if (command.status === 'done') {
			resolve();
		} else if (command.status === 'running') {
			taken ??= setTimeout(resolve, TAKEN_MS);
		}
	}).finally(() => clearTimeout(taken));
}
