import { describe, expect, it } from 'vitest';
import { didWork, sameModelElsewhere } from './authors';
import { placeOfDirect, placeOfRemote, workerOf } from './worker';

const of = (machineId: string, agent: string, model = '') => workerOf({ machineId, agent, model, device: 'PC' });
const codex = of('m1', 'Codex: Work', 'gpt-5');

describe('the author of a pull request', () => {
	it('cannot review it, directly or through the relay', () => {
		const device = { id: 'm1', name: 'Office PC', agents: [{ url: 'http://a', title: 'Codex: Work' }] };

		expect(didWork([codex], workerOf(placeOfDirect({ url: 'http://a', name: 'Codex', device, app: { id: 'd', name: 'App' } })))).toBe(true);
		// An older device does not say its model.
		expect(didWork([codex], workerOf(placeOfRemote({ id: 'm1-1', machineId: 'm1', name: 'Office PC', agentName: 'Codex: Work' })))).toBe(true);
	});

	it('can be several', () => {
		const claude = of('m2', 'Claude: Home', 'opus');

		expect([codex, claude, of('m1', 'Claude: Work', 'opus')].map((one) => didWork([codex, claude], one))).toEqual([true, true, false]);
	});

	it('is the same model under another name on that computer too', () => {
		expect(didWork([codex], of('m1', 'Codex: Home', 'GPT-5'))).toBe(true);
		expect(didWork([of('m1', 'A')], of('m1', 'B'))).toBe(false);
	});

	it('may be the same model on another device, with a hint', () => {
		const other = of('m2', 'Codex: Work', 'gpt-5');

		expect([didWork([codex], other), sameModelElsewhere([codex], other)]).toEqual([false, true]);
		expect(sameModelElsewhere([codex], codex)).toBe(false);
		expect(sameModelElsewhere([of('m1', 'A')], of('m2', 'B'))).toBe(false);
	});

	it('is nobody when no task is linked', () => {
		expect([didWork([], codex), sameModelElsewhere([], codex)]).toEqual([false, false]);
	});
});
