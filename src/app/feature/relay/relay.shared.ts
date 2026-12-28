import type { OrganizationDevice } from '../organizations/organizations.utils';
import { isOnline, type Machine } from './relay.model';

/** The longest message a shared model takes; the Firestore rules and waw-code-device have the same limit. */
export const MAX_SHARED_PROMPT = 24_000;

const PREFIX = 'org';
const SEPARATOR = '~';

/** A model of a computer that another member shares with an organization. */
export interface SharedModel {
	orgId: string;
	/** The computer's document in the organization. */
	documentId: string;
	model: string;
}

/** One id for a shared model, used wherever the id of a linked device is. */
export const sharedId = ({ orgId, documentId, model }: SharedModel) => [PREFIX, orgId, documentId, model].join(SEPARATOR);

/**
 * The computers a project can use: all of the account's own, and those shared with the project's organization. A project
 * of an organization stays away from other organizations; a personal one is only the account's, so it may use any.
 */
export const projectMachines = (machines: readonly Machine[], orgId = ''): Machine[] =>
	machines.filter(({ organization }) => !organization || !orgId || organization.id === orgId);

/**
 * The computers the app may pick by itself for a project's text: the account's own and those shared with exactly the
 * project's organization. A personal project's text goes to another member only when the person picks their computer.
 */
export const trustedMachines = (machines: readonly Machine[], orgId = ''): Machine[] =>
	machines.filter(({ organization }) => !organization || organization.id === orgId);

/** Stands in the place of the model for all the sessions of a computer. */
const SESSIONS = 'sessions';

/** The address of a session: on a shared computer the same for every model, else the agent's own. */
export function sessionHome(id: string): string {
	const shared = parseSharedId(id);

	return shared ? sharedId({ ...shared, model: SESSIONS }) : id;
}

export function parseSharedId(id: string): SharedModel | null {
	const [prefix, orgId, documentId, model, ...rest] = id.split(SEPARATOR);

	return prefix === PREFIX && orgId && documentId && model && !rest.length ? { orgId, documentId, model } : null;
}

/**
 * The computers other members share, each with its models as agents; those online come first. One shared with two
 * organizations is there for each of them, because its sessions are kept apart; the organization's name tells them apart.
 */
export function sharedMachines(devices: Record<string, OrganizationDevice[]>, ownUid: string, orgNames: Record<string, string>, now = Date.now()): Machine[] {
	const all = Object.entries(devices).flatMap(([orgId, list]) => list.map((device) => ({ orgId, device })));

	return all
		// The own computer is among the linked devices.
		.filter(({ device }) => device.shareModels && device.ownerUid !== ownUid)
		.map(({ orgId, device }) => {
			const twice = all.some((other) => other.orgId !== orgId && other.device.id === device.id && other.device.shareModels);
			const name = `${device.name} (${device.ownerEmail}${twice ? `, ${orgNames[orgId] ?? orgId}` : ''})`;
			// Sharing writes the document too, so only the models it lists prove that the computer itself answered.
			const up = isOnline(device, now) && device.agents.length > 0;
			const at = (model: string, online: boolean) => ({
				id: sharedId({ orgId, documentId: device.id, model }),
				name,
				platform: '',
				agentName: model === SESSIONS ? '' : model,
				allowRemoteApprovals: false,
				lastSeen: device.lastSeen,
				maxPrompt: MAX_SHARED_PROMPT,
				online,
			});

			return {
				id: `${PREFIX}${SEPARATOR}${orgId}${SEPARATOR}${device.id}`,
				name,
				online: up,
				shared: true,
				organization: { id: orgId, name: orgNames[orgId] ?? orgId },
				sessions: at(SESSIONS, up),
				agents: device.agents.map((model) => at(model, up)),
			};
		})
		.sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
}
