import type { SessionSummary } from '@wawjs/ai-api-schema';

/**
 * A project groups sessions of one agent. The agent API has no projects, so the app keeps them in
 * Firestore under the signed-in account: `agentApps/{appId}/users/{uid}/projects/{id}`.
 */
export interface Project {
	id: string;
	name: string;
	/** The agent address the sessions live on; the projects page shows those of the connected agent. */
	agentUrl: string;
	/** Session ids, newest first. */
	sessionIds: string[];
	createdAt: Date | null;
	updatedAt: Date | null;
}

/** A project with the agent's sessions that belong to it. */
export interface ProjectGroup {
	project: Project;
	sessions: SessionSummary[];
}
