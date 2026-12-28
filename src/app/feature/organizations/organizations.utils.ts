export interface Organization {
	id: string;
	name: string;
	ownerUid: string;
	ownerEmail: string;
	/** Emails of everyone in it, the owner included. */
	members: string[];
	/** The GitHub organizations and profiles whose repositories are offered for its projects. */
	githubAccounts: string[];
}

export const NAME_LIMIT = 80;
export const MEMBER_LIMIT = 100;

export function cleanName(value: string): string {
	return value.trim().replace(/\s+/g, ' ').slice(0, NAME_LIMIT);
}

/** A member's email as it is stored and compared; empty when it is not an email. */
export function cleanEmail(value: string): string {
	const email = value.trim().toLowerCase();

	return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
}

export function toOrganization(id: string, data: Record<string, unknown>): Organization | null {
	const { name, ownerUid, ownerEmail, members, githubAccounts } = data;

	if (typeof name !== 'string' || typeof ownerUid !== 'string' || typeof ownerEmail !== 'string' || !Array.isArray(members)) {
		return null;
	}

	const texts = (list: unknown[]) => list.filter((item): item is string => typeof item === 'string' && !!item);

	return { id, name, ownerUid, ownerEmail, members: texts(members), githubAccounts: Array.isArray(githubAccounts) ? texts(githubAccounts) : [] };
}

/** A computer a member shares with an organization: its local models, never their Codex, Claude and Grok accounts. */
export interface OrganizationDevice {
	id: string;
	name: string;
	/** The local models that are ready; the computer itself keeps them current. */
	agents: string[];
	ownerUid: string;
	ownerEmail: string;
	/** False for a device listed before models could be shared: it gives nobody access. */
	shareModels: boolean;
	/** ms since epoch of the last sign of the computer. */
	lastSeen: number;
}

export function toOrganizationDevice(id: string, data: Record<string, unknown>): OrganizationDevice | null {
	const { name, agents, ownerUid, ownerEmail, updatedAt } = data;

	if (typeof name !== 'string' || typeof ownerUid !== 'string' || typeof ownerEmail !== 'string' || !Array.isArray(agents)) {
		return null;
	}

	const seen = updatedAt as { toMillis?: () => number } | undefined;

	return {
		id,
		name,
		ownerUid,
		ownerEmail,
		agents: agents.filter((item): item is string => typeof item === 'string'),
		shareModels: data['shareModels'] === true,
		lastSeen: typeof seen?.toMillis === 'function' ? seen.toMillis() : 0,
	};
}
