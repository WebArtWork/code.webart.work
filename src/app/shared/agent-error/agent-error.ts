import { AgentApiError, describeError } from '@wawjs/ai-client';

/**
 * What went wrong with the agent, as English source text for the `tr` pipe. The client's own text names the
 * address and allowed origins, which has no translation and tells a person nothing to do.
 */
export function agentError(error: unknown): string {
	if (error instanceof AgentApiError && error.code === 'network') {
		return 'The agent does not answer. Check that it is running.';
	}

	return describeError(error);
}
