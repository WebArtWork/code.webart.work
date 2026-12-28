import type { OrganizationDevice } from '../organizations/organizations.utils';
import { parseSharedId, projectMachines, trustedMachines, sessionHome, sharedId, sharedMachines } from './relay.shared';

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
			},
			'me',
			{},
			1000,
		);

		expect(machines).toHaveLength(1);
		expect(machines[0]).toMatchObject({ name: 'PC (host@example.com)', online: true, shared: true });
		expect(machines[0].agents.map(({ agentName, allowRemoteApprovals }) => [agentName, allowRemoteApprovals])).toEqual([
			['waw-llm-phi:4-mini', false],
			['waw-llm-qwen:3.5-4b', false],
		]);
	});

	it('keeps a computer shared with two organizations apart, so a saved choice and its sessions stay', () => {
		const machines = sharedMachines({ o1: [device()], o2: [device()] }, 'me', { o1: 'One', o2: 'Two' }, 1000);

		expect(machines.map(({ name }) => name)).toEqual(['PC (host@example.com, One)', 'PC (host@example.com, Two)']);
		expect(new Set(machines.flatMap(({ agents }) => agents.map(({ id }) => id))).size).toBe(4);
	});

	it('are for the projects of their organization, and the own computers for every project', () => {
		const own = { id: 'm1', name: 'Mine', online: false, agents: [] };
		const all = [own, ...sharedMachines({ o1: [device()], o2: [device({ id: 'host_d2' })] }, 'me', { o1: 'One' }, 1000)];
		const ids = (orgId?: string) => projectMachines(all, orgId).map(({ organization }) => organization?.id ?? 'own');

		expect(ids('o1')).toEqual(['own', 'o1']);
		expect(ids('o3')).toEqual(['own']);
		// A personal project is only the account's.
		expect(ids()).toEqual(['own', 'o1', 'o2']);
		// Without a choice of the person, a personal project's text stays on the own computers.
		expect(trustedMachines(all).map(({ id }) => id)).toEqual(['m1']);
		expect(trustedMachines(all, 'o1').map(({ organization }) => organization?.id)).toEqual([undefined, 'o1']);
		expect(all.map(({ organization }) => organization?.name)).toEqual([undefined, 'One', 'o2']);
	});

	it('finds the sessions of a computer at one address, also when no model is ready', () => {
		const home = sessionHome(sharedId({ orgId: 'o1', documentId: 'host_d1', model: 'waw-llm-phi:4-mini' }));
		const machine = (agents: string[]) => sharedMachines({ o1: [device({ agents })] }, 'me', {}, 1000)[0];

		expect(machine([]).sessions).toMatchObject({ id: home, online: false });
		expect(machine(['waw-llm-qwen:3.5-4b']).sessions?.id).toBe(home);
		expect(sessionHome('d1-waw-code')).toBe('d1-waw-code');
	});

	it('is offline without a heartbeat or without a model', () => {
		expect(sharedMachines({ o1: [device()] }, 'me', {}, 10 * 60_000)[0].online).toBe(false);
		expect(sharedMachines({ o1: [device({ agents: [] })] }, 'me', {}, 1000)[0].online).toBe(false);
	});
});
