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

export function parseSharedId(id: string): SharedModel | null {
	const [prefix, orgId, documentId, model, ...rest] = id.split(SEPARATOR);

	return prefix === PREFIX && orgId && documentId && model && !rest.length ? { orgId, documentId, model } : null;
}

/** The computers other members share, each with its models as agents; those online come first. */
export function sharedMachines(devices: Record<string, OrganizationDevice[]>, ownUid: string, now = Date.now()): Machine[] {
	const seen = new Set<string>();

	return Object.entries(devices)
		.flatMap(([orgId, list]) => list.map((device) => ({ orgId, device })))
		.filter(({ device }) => {
			// The own computer is among the linked devices; one shared with two organizations shows once.
			if (!device.shareModels || device.ownerUid === ownUid || seen.has(device.id)) {
				return false;
			}

			seen.add(device.id);
			return true;
		})
		.map(({ orgId, device }) => {
			const name = `${device.name} (${device.ownerEmail})`;
			const online = device.agents.length > 0 && isOnline(device, now);

			return {
				id: `${PREFIX}${SEPARATOR}${orgId}${SEPARATOR}${device.id}`,
				name,
				online,
				shared: true,
				agents: device.agents.map((model) => ({
					id: sharedId({ orgId, documentId: device.id, model }),
					name,
					platform: '',
					agentName: model,
					allowRemoteApprovals: false,
					lastSeen: device.lastSeen,
					maxPrompt: MAX_SHARED_PROMPT,
					online,
				})),
			};
		})
		.sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
}
