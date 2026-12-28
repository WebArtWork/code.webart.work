import { describe, expect, it } from 'vitest';
import { sharedId } from '../relay/relay.shared';
import { placeOfDirect, placeOfRemote, realModel, workerOf } from './worker';

const app = { id: 'dapp', name: 'Windows app' };
const device = { id: 'm1', name: 'Office PC', agents: [{ url: 'http://127.0.0.1:53100', title: 'Codex: Work' }] };

describe('workerOf', () => {
	it('gives the same worker directly and through the relay', () => {
		const direct = workerOf(placeOfDirect({ url: 'http://127.0.0.1:53100', name: 'Codex', model: 'gpt-5', device, app }));
		const relay = workerOf(placeOfRemote({ id: 'm1-a1', machineId: 'm1', name: 'Office PC', agentName: 'Codex: Work', model: 'gpt-5' }));

		expect(direct).toEqual(relay);
		expect(direct).toEqual({ id: 'm1/codex: work', agent: 'Codex: Work', model: 'gpt-5', device: 'Office PC' });
	});

	it('does so for an agent that the app itself shares', () => {
		const direct = workerOf(placeOfDirect({ url: 'http://127.0.0.1:53012', name: 'wawCode', model: 'm', device, app }));
		const relay = workerOf(placeOfRemote({ id: 'dapp', name: 'Windows app', agentName: 'wawCode', model: 'm' }));

		expect(direct).toEqual(relay);
	});

	it('knows the computer of a shared model without its owner', () => {
		const id = sharedId({ orgId: 'o1', documentId: 'uid9_m1', model: 'waw-llm-qwen:3.5-4b' });

		expect(workerOf(placeOfRemote({ id, name: 'Office PC (a@b.c)', agentName: 'waw-llm-qwen:3.5-4b' }))).toEqual({
			id: 'm1/waw-llm-qwen:3.5-4b',
			agent: 'waw-llm-qwen:3.5-4b',
			model: 'waw-llm-qwen:3.5-4b',
			device: 'Office PC (a@b.c)',
		});
	});

	it('tells accounts and computers apart, holds no address, and fits the rules', () => {
		const of = (machineId: string, agent: string) => workerOf({ machineId, agent, device: 'PC' }).id;

		expect(new Set([of('m1', 'Codex: Work'), of('m1', 'Codex: Home'), of('m2', 'Codex: Work')]).size).toBe(3);
		expect(JSON.stringify(workerOf(placeOfDirect({ url: 'http://10.0.0.5:1', name: 'x'.repeat(300), app })))).not.toContain('10.0.0.5');
		expect(of('m1', 'x'.repeat(300))).toBe(of('m1', 'x'.repeat(80)));
		expect(of('m'.repeat(300), 'x')).toHaveLength(200);
	});

	it('leaves the model empty when nobody says which one it is', () => {
		expect(realModel('auto', undefined, 'default')).toBe('');
		expect(realModel('auto', 'waw-llm-qwen:3.5-4b')).toBe('waw-llm-qwen:3.5-4b');
	});
});
