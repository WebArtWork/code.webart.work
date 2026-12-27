import type { Event } from '@wawjs/ai-client';
import { RelayBridge, type BridgeClient } from './relay.bridge';
import { MemoryRelayStore } from './relay.memory-store';
import { transcriptFromLog, turnRunning, type LogEntry, type PendingApproval } from './relay.model';

const DEVICE = 'dhome';

const event = (sessionId: string, seq: number, rest: Record<string, unknown>) =>
	({ schemaVersion: '0.2', sessionId, seq, ...rest }) as unknown as Event;

/** A fake agent: each prompt streams the given events. */
function fakeClient(script: (sessionId: string, text: string) => Event[] | Error) {
	const calls: string[] = [];
	const client = {
		createSession: async (request?: { title?: string }) => {
			calls.push(`createSession ${request?.title ?? ''}`.trim());

			return { id: 's_one', title: request?.title ?? null };
		},
		sendMessage: async function* (sessionId: string, text: string) {
			calls.push(`send ${sessionId} ${text}`);

			const result = script(sessionId, text);

			if (result instanceof Error) {
				throw result;
			}

			for (const item of result) {
				yield item;
			}
		},
		approve: async (sessionId: string, approval: { callId: string; approved: boolean; remember?: boolean }) => {
			calls.push(`approve ${sessionId} ${approval.callId} ${approval.approved}${approval.remember ? ' remember' : ''}`);
		},
		cancel: async (sessionId: string) => {
			calls.push(`cancel ${sessionId}`);
		},
	};

	return { client: client as unknown as BridgeClient, calls };
}

const simpleTurn = (sessionId: string): Event[] => [
	event(sessionId, 0, { type: 'message_start', messageId: 'm_1' }),
	event(sessionId, 1, { type: 'text', delta: 'Hello ' }),
	event(sessionId, 2, { type: 'text', delta: 'world' }),
	event(sessionId, 3, { type: 'done', stopReason: 'end' }),
];

/** Waits until the condition holds, letting the bridge's promises run. */
async function until(condition: () => boolean) {
	for (let i = 0; i < 200 && !condition(); i++) {
		await new Promise((resolve) => setTimeout(resolve, 5));
	}

	expect(condition()).toBe(true);
}

async function setup(
	script: (sessionId: string, text: string) => Event[] | Error = (sessionId) => simpleTurn(sessionId),
	allowRemoteApprovals = false,
) {
	const store = new MemoryRelayStore();
	const { client, calls } = fakeClient(script);
	const pending: PendingApproval[][] = [];
	const bridge = new RelayBridge({
		store,
		client,
		device: { id: DEVICE, name: 'Home', platform: 'Windows app', agentName: 'waw-code' },
		allowRemoteApprovals: () => allowRemoteApprovals,
		onPending: (list) => pending.push(list),
		flushMs: 5,
		heartbeatMs: 20,
	});

	await bridge.start();

	return { store, bridge, calls, pending };
}

const status = (store: MemoryRelayStore, id: string) => store.commands.get(DEVICE)?.get(id)?.['status'];

describe('the relay host bridge', () => {
	it('lists the device, with a heartbeat, and takes it off when stopped', async () => {
		const { store, bridge } = await setup();
		const first = store.devices.get(DEVICE)!;

		expect(first).toMatchObject({ name: 'Home', platform: 'Windows app', agentName: 'waw-code', allowRemoteApprovals: false });

		store.now = () => first.lastSeen + 5000;
		await until(() => store.devices.get(DEVICE)!.lastSeen > first.lastSeen);
		await bridge.stop();

		expect(store.devices.has(DEVICE)).toBe(false);
	});

	it('says when another device removed this one, and does not list it again', async () => {
		const store = new MemoryRelayStore();
		let removed = 0;
		const bridge = new RelayBridge({
			store,
			client: fakeClient(simpleTurn).client,
			device: { id: DEVICE, name: 'Home', platform: 'Windows app', agentName: 'waw-code' },
			allowRemoteApprovals: () => false,
			onRemoved: () => removed++,
			heartbeatMs: 5,
		});

		await bridge.start();
		await store.removeDevice(DEVICE);
		await until(() => removed > 0);
		await new Promise((resolve) => setTimeout(resolve, 40));

		expect(removed).toBe(1);
		expect(store.devices.has(DEVICE)).toBe(false);
		await bridge.stop();
	});

	it('creates a session and runs a prompt from another device; the log tells the story', async () => {
		const { store, bridge, calls } = await setup();
		const created = await store.sendCommand(DEVICE, { type: 'createSession' });

		await until(() => status(store, created) === 'done');

		const sessionId = store.commands.get(DEVICE)!.get(created)!['resultSessionId'] as string;

		expect(sessionId).toBe('s_one');

		const sent = await store.sendCommand(DEVICE, { type: 'message', sessionId, text: 'Say hello' });

		await until(() => status(store, sent) === 'done');

		expect(calls).toContain('send s_one Say hello');
		expect(store.sessions.get(DEVICE)!.get('s_one')!.title).toBe('Say hello');

		const log = store.logs.get(`${DEVICE}/s_one`)!;

		expect(log[0]).toMatchObject({ kind: 'user', text: 'Say hello' });
		expect(turnRunning(log)).toBe(false);

		const transcript = transcriptFromLog(log);

		expect(transcript.items.map((item) => item.kind)).toEqual(['user', 'text']);
		expect(transcript.items[1]).toMatchObject({ kind: 'text', text: 'Hello world' });
		await bridge.stop();
	});

	it('writes fewer entries than events: neighbouring text is merged', async () => {
		const long = (sessionId: string): Event[] => [
			event(sessionId, 0, { type: 'message_start', messageId: 'm_1' }),
			...Array.from({ length: 50 }, (_, i) => event(sessionId, i + 1, { type: 'text', delta: `w${i} ` })),
			event(sessionId, 51, { type: 'done', stopReason: 'end' }),
		];
		const { store, bridge } = await setup(long);
		const id = await store.sendCommand(DEVICE, { type: 'message', sessionId: 's_one', text: 'go' });

		await until(() => status(store, id) === 'done');

		const log = store.logs.get(`${DEVICE}/s_one`)!;

		expect(log.length).toBeLessThan(10);
		expect(transcriptFromLog(log).items[1]).toMatchObject({ text: expect.stringContaining('w49') });
		await bridge.stop();
	});

	it('keeps log entries in the order they were written', async () => {
		const { store, bridge } = await setup();
		const id = await store.sendCommand(DEVICE, { type: 'message', sessionId: 's_one', text: 'order' });

		await until(() => status(store, id) === 'done');

		const numbers = store.logs.get(`${DEVICE}/s_one`)!.map((entry: LogEntry) => entry.n);

		expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
		expect(new Set(numbers).size).toBe(numbers.length);
		await bridge.stop();
	});

	it('answers approvals on this computer by default and refuses them from afar', async () => {
		const ask = (sessionId: string): Event[] => [
			event(sessionId, 0, { type: 'message_start', messageId: 'm_1' }),
			event(sessionId, 1, { type: 'tool_call', callId: 'c_1', tool: 'shell.run', input: { command: 'dir' }, needsApproval: true }),
			event(sessionId, 2, { type: 'approval_request', callId: 'c_1', tool: 'shell.run', input: { command: 'dir' }, access: ['execute'], summary: 'Run dir' }),
			event(sessionId, 3, { type: 'done', stopReason: 'end' }),
		];
		const { store, bridge, calls, pending } = await setup(ask);
		const sent = await store.sendCommand(DEVICE, { type: 'message', sessionId: 's_one', text: 'list' });

		await until(() => status(store, sent) === 'done');
		expect(pending.some((list) => list.some((item) => item.callId === 'c_1'))).toBe(true);

		const remote = await store.sendCommand(DEVICE, { type: 'approval', sessionId: 's_one', callId: 'c_1', decision: 'approve' });

		await until(() => status(store, remote) === 'error');
		expect(store.commands.get(DEVICE)!.get(remote)!['error']).toMatch(/computer that runs the agent/);
		expect(calls.some((call) => call.startsWith('approve'))).toBe(false);
		await bridge.stop();
	});

	it('lets a person at the computer answer an approval the turn is waiting for', async () => {
		const store = new MemoryRelayStore();
		const calls: string[] = [];
		let release: () => void = () => undefined;
		const gate = new Promise<void>((resolve) => (release = resolve));
		const client = {
			createSession: async () => ({ id: 's_one', title: null }),
			sendMessage: async function* (sessionId: string) {
				yield event(sessionId, 0, { type: 'approval_request', callId: 'c_2', tool: 'files.write', input: {}, access: ['write'], summary: 'Write a file' });
				await gate;
				yield event(sessionId, 1, { type: 'tool_result', callId: 'c_2', output: 'ok', isError: false });
				yield event(sessionId, 2, { type: 'done', stopReason: 'end' });
			},
			approve: async (sessionId: string, approval: { callId: string; approved: boolean }) => {
				calls.push(`approve ${sessionId} ${approval.callId} ${approval.approved}`);
				release();
			},
			cancel: async () => undefined,
		} as unknown as BridgeClient;
		const bridge = new RelayBridge({
			store,
			client,
			device: { id: DEVICE, name: 'Home', platform: 'Windows app', agentName: 'waw-code' },
			allowRemoteApprovals: () => false,
			flushMs: 5,
		});

		await bridge.start();

		const sent = await store.sendCommand(DEVICE, { type: 'message', sessionId: 's_one', text: 'write' });

		await until(() => bridge.pending.length === 1);
		expect(bridge.pending[0]).toMatchObject({ callId: 'c_2', tool: 'files.write', summary: 'Write a file', sessionId: 's_one' });
		expect(status(store, sent)).toBe('running');

		await bridge.resolve('c_2', 'approve');
		await until(() => status(store, sent) === 'done');
		expect(calls).toEqual(['approve s_one c_2 true']);
		expect(bridge.pending).toEqual([]);
		await bridge.stop();
	});

	it('takes approvals from afar only when the host allows it', async () => {
		const { store, bridge, calls } = await setup(undefined, true);
		const remote = await store.sendCommand(DEVICE, { type: 'approval', sessionId: 's_one', callId: 'c_1', decision: 'remember' });

		await until(() => status(store, remote) === 'done');
		expect(calls).toContain('approve s_one c_1 true remember');

		const deny = await store.sendCommand(DEVICE, { type: 'approval', sessionId: 's_one', callId: 'c_9', decision: 'deny' });

		await until(() => status(store, deny) === 'done');
		expect(calls).toContain('approve s_one c_9 false');
		await bridge.stop();
	});

	it('starts nothing when sharing ends while a command is still being taken', async () => {
		const store = new MemoryRelayStore();
		const { client, calls } = fakeClient((sessionId) => simpleTurn(sessionId));
		const update = store.updateCommand.bind(store);
		const statuses: unknown[] = [];
		let release = () => {};
		const held = new Promise<void>((resolve) => (release = resolve));

		store.updateCommand = async (deviceId, id, change) => {
			statuses.push(change.status);

			if (change.status === 'running') {
				await held;
			}

			await update(deviceId, id, change);
		};

		const bridge = new RelayBridge({
			store,
			client,
			device: { id: DEVICE, name: 'Home', platform: 'Windows app', agentName: 'waw-code' },
			allowRemoteApprovals: () => false,
		});

		await bridge.start();
		await store.sendCommand(DEVICE, { type: 'message', sessionId: 's_one', text: 'go' });
		await until(() => statuses.includes('running'));
		await bridge.stop();
		release();
		await until(() => statuses.includes('error'));
		expect(calls).toEqual([]);
	});

	it('cancels a turn', async () => {
		const { store, bridge, calls } = await setup();
		const id = await store.sendCommand(DEVICE, { type: 'cancel', sessionId: 's_one' });

		await until(() => status(store, id) === 'done');
		expect(calls).toContain('cancel s_one');
		await bridge.stop();
	});

	it('ends the log with a done event and reports the error when the agent fails', async () => {
		const { store, bridge } = await setup(() => new Error('the agent is gone'));
		const id = await store.sendCommand(DEVICE, { type: 'message', sessionId: 's_one', text: 'hi' });

		await until(() => status(store, id) === 'error');
		expect(store.commands.get(DEVICE)!.get(id)!['error']).toBe('the agent is gone');

		const log = store.logs.get(`${DEVICE}/s_one`)!;

		expect(turnRunning(log)).toBe(false);
		expect(log.map((entry) => entry.type ?? entry.kind)).toEqual(['user', 'error', 'done']);
		await bridge.stop();
	});

	it('refuses commands that are not valid, and carries out nothing else', async () => {
		const { store, bridge, calls } = await setup();

		store.writeRaw(DEVICE, 'bad1', { type: 'deleteSession', sessionId: 's_one', status: 'pending' });
		store.writeRaw(DEVICE, 'bad2', { type: 'message', sessionId: '../etc', text: 'x', status: 'pending' });
		store.writeRaw(DEVICE, 'bad3', { type: 'message', sessionId: 's_one', text: '   ', status: 'pending' });

		await until(() => ['bad1', 'bad2', 'bad3'].every((id) => status(store, id) === 'error'));
		expect(calls).toEqual([]);
		await bridge.stop();
	});

	it('marks commands that were running when the app restarted', async () => {
		const store = new MemoryRelayStore();

		store.writeRaw(DEVICE, 'old', { type: 'message', sessionId: 's_one', text: 'x', status: 'running' });

		const { client, calls } = fakeClient(() => simpleTurn('s_one'));
		const bridge = new RelayBridge({
			store,
			client,
			device: { id: DEVICE, name: 'Home', platform: 'Windows app', agentName: 'waw-code' },
			allowRemoteApprovals: () => false,
		});

		await bridge.start();
		await until(() => status(store, 'old') === 'error');
		expect(calls).toEqual([]);
		await bridge.stop();
	});
});
