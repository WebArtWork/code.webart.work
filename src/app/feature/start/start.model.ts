import type { SessionSummary } from '@wawjs/ai-client';

/**
 * What the desktop app opens at start: the newest session when it is still empty, otherwise a new
 * one. Old conversations stay in the sidebar; starting never piles up empty sessions. A session that
 * was named, belongs to a project or runs on another model than `model` is not taken for a new one.
 */
export function chatToOpen(sessions: readonly SessionSummary[], model = ''): { open: string } | { create: true } {
	const newest = [...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

	const empty = newest?.messageCount === 0 && !newest.title && !newest.projectId && (!model || newest.model === model);

	return newest && empty ? { open: newest.id } : { create: true };
}

/**
 * Tries `attempt` until it gives a value, up to `tries` times, `delayMs` apart. The agent of this
 * computer needs a few seconds to start (the app may start it in the background at the same time),
 * and a file read can fail once while npm or an antivirus still holds it; one try is not enough.
 */
export async function retry<T>(
	attempt: () => Promise<T | null | undefined | false>,
	tries: number,
	delayMs: number,
	sleep: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms)),
): Promise<T | null> {
	for (let index = 0; index < tries; index++) {
		const value = await attempt().catch(() => null);

		if (value) {
			return value;
		}

		if (index < tries - 1) {
			await sleep(delayMs);
		}
	}

	return null;
}
