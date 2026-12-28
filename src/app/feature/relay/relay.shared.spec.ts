import type { OrganizationDevice } from '../organizations/organizations.utils';
import { parseSharedId, sharedId, sharedMachines } from './relay.shared';

const device = (extra: Partial<OrganizationDevice> = {}): OrganizationDevice => ({
	id: 'host_d1',
	name: 'PC',
	agents: ['waw-llm-phi:4-mini', 'waw-llm-qwen:3.5-4b'],
	ownerUid: 'host',
	ownerEmail: 'host@example.com',
	shareModels: true,
	lastSeen: 1000,
	...extra,
});

describe('models shared with an organization', () => {
	it('has one id for a model, unlike the id of a linked device', () => {
		const model = { orgId: 'o1', documentId: 'host_d1', model: 'waw-llm-phi:4-mini' };

		expect(parseSharedId(sharedId(model))).toEqual(model);
		expect(parseSharedId('d1-waw-code')).toBeNull();
		expect(parseSharedId('org~o1~host_d1')).toBeNull();
	});

	it('shows the models of other members and nothing of a device that is only listed', () => {
		const machines = sharedMachines(
			{
				o1: [device(), device({ id: 'host_d2', shareModels: false, agents: ['Claude: Main'] }), device({ id: 'me_d1', ownerUid: 'me' })],
				o2: [device()],
			},
			'me',
			1000,
		);

		expect(machines).toHaveLength(1);
		expect(machines[0]).toMatchObject({ name: 'PC (host@example.com)', online: true, shared: true });
		expect(machines[0].agents.map(({ agentName, allowRemoteApprovals }) => [agentName, allowRemoteApprovals])).toEqual([
			['waw-llm-phi:4-mini', false],
			['waw-llm-qwen:3.5-4b', false],
		]);
	});

	it('is offline without a heartbeat or without a model', () => {
		expect(sharedMachines({ o1: [device()] }, 'me', 10 * 60_000)[0].online).toBe(false);
		expect(sharedMachines({ o1: [device({ agents: [] })] }, 'me', 1000)[0].online).toBe(false);
	});
});
