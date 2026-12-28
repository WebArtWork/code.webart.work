import type { Event } from '@wawjs/ai-client';
import type { LogEntry } from '../relay/relay.model';
import type { RelayStore, Unsubscribe } from '../relay/relay.store';

const TIMEOUT_MS = 15 * 60_000;

/** What the log of a review's turn says so far. */
export function reviewFromLog(entries: LogEntry[]) {
	let text = '';
	let failure = '';
	let done = false;
	const approvals: string[] = [];

	for (const entry of [...entries].sort((a, b) => a.n - b.n)) {
		if (entry.kind !== 'event') {
			continue;
		}

		let event: Event;

		try {
			event = JSON.parse(entry.json ?? '') as Event;
		} catch {
			continue;
		}

		if (event.type === 'text') {
			text += event.delta;
		} else if (event.type === 'approval_request') {
			approvals.push(event.callId);
		} else if (event.type === 'error') {
			failure ||= event.message;
		} else if (event.type === 'done') {
			done = true;
			failure ||= event.stopReason === 'end' ? '' : `The review stopped: ${event.stopReason}`;
		}
	}

	return { text, failure, done, approvals };
}

/**
 * Runs one review turn on a linked device and gives the agent's answer. Every approval it asks for is
 * refused, as on a connected agent: a review reads the diff in the message and changes nothing.
 */
export async function runRelayReview(
	store: Pick<RelayStore, 'sendCommand' | 'watchCommand' | 'watchLog'>,
	deviceId: string,
	sessionId: string,
	prompt: string,
	timeoutMs = TIMEOUT_MS,
): Promise<string> {
	const commandId = await store.sendCommand(deviceId, { type: 'message', sessionId, text: prompt });
	const stops: Unsubscribe[] = [];
	const refused = new Set<string>();
	let over = false;

	return new Promise<string>((resolve, reject) => {
		const end = () => {
			over = true;
			clearTimeout(timer);
			stops.forEach((stop) => stop());
		};
		const fail = (error: unknown) => {
			end();
			reject(error instanceof Error ? error : new Error(String(error)));
		};
		const timer = setTimeout(() => {
			// Nobody waits for the answer any more, so the device should not go on with it.
			void store.sendCommand(deviceId, { type: 'cancel', sessionId }).catch(() => undefined);
			fail(new Error('The device did not finish the review.'));
		}, timeoutMs);
		const keep = (stop: Unsubscribe) => (over ? stop() : stops.push(stop));

		store
			.watchLog(
				deviceId,
				sessionId,
				(entries) => {
					if (over) {
						return;
					}

					const turn = reviewFromLog(entries);

					for (const callId of turn.approvals.filter((id) => !refused.has(id))) {
						refused.add(callId);
						void store.sendCommand(deviceId, { type: 'approval', sessionId, callId, decision: 'deny' }).catch(fail);
					}

					if (turn.done) {
						end();

						if (turn.failure) {
							reject(new Error(turn.failure));
						} else {
							resolve(turn.text);
						}
					}
				},
				fail,
			)
			.then(keep, fail);
		store
			.watchCommand(
				deviceId,
				commandId,
				(command) => {
					if (!over && command?.status === 'error') {
						fail(new Error(command.error || 'The device could not run it.'));
					}
				},
				fail,
			)
			.then(keep, fail);
	});
}
