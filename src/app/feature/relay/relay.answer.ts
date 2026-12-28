import type { LogEntry, RelayCommand } from './relay.model';
import type { RelayStore, Unsubscribe } from './relay.store';

/** How long a device may take to answer. */
const ANSWER_MS = 30_000;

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

/** An event of the agent itself: the device writes `error` and `done` also for an agent it could not reach. */
const fromAgent = ({ kind, type }: LogEntry) => kind === 'event' && type !== 'error' && type !== 'done';

/**
 * Resolves when the agent of the device has taken the first message of a session. A device says "running" before it
 * asks its agent, so only an event of the agent in the session's log, or the end of the turn, counts. A command can
 * fail after its agent has worked, so the log decides then too: only without such an event is it refused.
 */
export function messageTaken(store: Pick<RelayStore, 'watchCommand' | 'watchLog'>, deviceId: string, sessionId: string, id: string): Promise<void> {
	let stop: Unsubscribe | undefined;
	let ended = false;
	/** Set when the command has failed, or is gone. */
	let refused: MessageRefused | undefined;
	/** The log has arrived, without an event of the agent. */
	let silent = false;

	return answer<void>(store, deviceId, id, (command, resolve, reject) => {
		if (command?.status === 'done') {
			return resolve();
		}

		if (!command || command.status === 'error') {
			refused = new MessageRefused(command?.error || 'The device could not run it.');

			if (silent) {
				return reject(refused);
			}
		}

		if ((refused || command?.status === 'running') && !stop) {
			stop = () => undefined;
			store
				.watchLog(
					deviceId,
					sessionId,
					(entries) => {
						silent = !entries.some(fromAgent);

						if (!silent) {
							resolve();
						} else if (refused) {
							reject(refused);
						}
					},
					reject,
				)
				.then((unsubscribe) => (ended ? unsubscribe() : (stop = unsubscribe)), reject);
		}
	}).finally(() => {
		ended = true;
		stop?.();
	});
}
