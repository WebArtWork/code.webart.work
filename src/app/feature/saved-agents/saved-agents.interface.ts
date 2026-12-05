/**
 * An agent address saved to the Google account, at `agentApps/{appId}/users/{uid}/agents/{id}`, so
 * every device can offer it. Never a token: tokens stay in each device's storage.
 */
export interface SavedAgent {
	/** Derived from the address (savedAgentId), so saving the same address twice updates one entry. */
	id: string;
	url: string;
	/** The agent's name from GET /v1/info when it was last connected. */
	name: string;
	updatedAt: Date | null;
}
