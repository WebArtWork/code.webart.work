import type { Event } from '@wawjs/ai-client';
import { describe, expect, it } from 'vitest';
import { RelayBridge, type BridgeClient } from '../relay/relay.bridge';
import { MemoryRelayStore } from '../relay/relay.memory-store';
import { runRelayReview } from './relay-review';

const event = (seq: number, rest: Record<string, unknown>) => ({ schemaVersion: '0.2', sessionId: 's_one', seq, ...rest }) as unknown as Event;

/** A device whose agent asks to write once, then answers. */
async function device(stopReason = 'end') {
	const approvals: boolean[] = [];
	let answered = () => {};
	const refused = new Promise<void>((resolve) => (answered = resolve));
	const client = {
		createSession: async () => ({ id: 's_one', title: null }),
		sendMessage: async function* () {
			yield event(0, { type: 'approval_request', callId: 'c_1', tool: 'files.write', summary: 'Write a file', access: ['write'] });
			await refused;
			yield event(1, { type: 'text', delta: 'Looks fine.\nVERDICT: PASS' });
			yield event(2, { type: 'done', stopReason });
		},
		approve: async (_: string, approval: { approved: boolean }) => {
			approvals.push(approval.approved);
			answered();
		},
		cancel: async () => undefined,
	} as unknown as BridgeClient;
	const store = new MemoryRelayStore();
	const bridge = new RelayBridge({
		store,
		client,
		device: { id: 'dhome', name: 'Home', platform: 'linux', agentName: 'Agent' },
		allowRemoteApprovals: () => false,
		flushMs: 1,
	});

	await bridge.start();

	return { store, bridge, approvals };
}

describe('a review on a linked device', () => {
	it('refuses every approval, also where remote approvals are off, and gives the answer', async () => {
		const { store, bridge, approvals } = await device();

		await expect(runRelayReview(store, 'dhome', 's_one', 'Review it', 2000)).resolves.toContain('VERDICT: PASS');
		expect(approvals).toEqual([false]);
		await bridge.stop();
	});

	it('fails when the turn does not end well', async () => {
		const { store, bridge } = await device('error');

		await expect(runRelayReview(store, 'dhome', 's_one', 'Review it', 2000)).rejects.toThrow('The review stopped: error');
		await bridge.stop();
	});

	it('stops the turn on the device when it takes too long', async () => {
		const sent: string[] = [];
		const store = {
			sendCommand: async (_: string, command: { type: string }) => (sent.push(command.type), 'c1'),
			watchCommand: async () => () => undefined,
			watchLog: async () => () => undefined,
		};

		await expect(runRelayReview(store, 'dhome', 's_one', 'Review it', 5)).rejects.toThrow('did not finish');
		expect(sent).toEqual(['message', 'cancel']);
	});
});
