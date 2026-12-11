import type { SessionSummary } from '@wawjs/ai-client';

/**
 * What the desktop app opens at start: the newest session when it is still empty, otherwise a new
 * one. Old conversations stay in the sidebar; starting never piles up empty sessions.
 */
export function chatToOpen(sessions: readonly SessionSummary[]): { open: string } | { create: true } {
	const newest = [...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

	return newest && newest.messageCount === 0 ? { open: newest.id } : { create: true };
}
