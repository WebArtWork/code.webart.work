import type { SavedAgent } from './saved-agents.interface';

export const SAVED_AGENT_URL_MAX = 300;
export const SAVED_AGENT_NAME_MAX = 80;

/** The address as it is saved: trimmed, without a trailing slash. Empty when it is too long. */
export function normalizeAgentUrl(url: string): string {
	const clean = url.trim().replace(/\/+$/, '');

	return clean.length <= SAVED_AGENT_URL_MAX ? clean : '';
}

/** The agent's name, trimmed and cut to what the rules allow. */
export function cleanAgentName(name: string): string {
	return name.trim().slice(0, SAVED_AGENT_NAME_MAX);
}

/**
 * A stable document id for an address (Firestore ids cannot contain "/"): a 53-bit hash of the
 * normalized address, in base 36 with an `a` prefix.
 */
export function savedAgentId(url: string): string {
	return `a${textHash(normalizeAgentUrl(url))}`;
}

/** A 53-bit hash in base 36. Not for secrets. */
export function textHash(text: string): string {
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;

	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);
		h1 = Math.imul(h1 ^ code, 2654435761);
		h2 = Math.imul(h2 ^ code, 1597334677);
	}

	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);

	return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Reads a saved agent document; null when it is not one this app wrote. */
export function toSavedAgent(id: string, data: unknown): SavedAgent | null {
	if (!data || typeof data !== 'object') {
		return null;
	}

	const { url, name, updatedAt } = data as Record<string, unknown>;

	if (typeof url !== 'string' || !url) {
		return null;
	}

	return {
		id,
		url,
		name: typeof name === 'string' ? name : '',
		updatedAt:
			updatedAt && typeof (updatedAt as { toDate?: unknown }).toDate === 'function'
				? (updatedAt as { toDate: () => Date }).toDate()
				: null,
	};
}

/** Most recently used first; entries still being written (no time yet) count as newest. */
export function sortSavedAgents(agents: SavedAgent[]): SavedAgent[] {
	const time = (agent: SavedAgent) => agent.updatedAt?.getTime() ?? Number.MAX_SAFE_INTEGER;

	return [...agents].sort((a, b) => time(b) - time(a));
}
