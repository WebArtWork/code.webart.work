export interface Organization {
	id: string;
	name: string;
	ownerUid: string;
	ownerEmail: string;
	/** Emails of everyone in it, the owner included. */
	members: string[];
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
	const { name, ownerUid, ownerEmail, members } = data;

	if (typeof name !== 'string' || typeof ownerUid !== 'string' || typeof ownerEmail !== 'string' || !Array.isArray(members)) {
		return null;
	}

	return { id, name, ownerUid, ownerEmail, members: members.filter((item): item is string => typeof item === 'string') };
}
