import { AgentApiError } from '@wawjs/ai-client';
import ua from '../../../i18n/ua.json';
import { agentError } from './agent-error';

describe('agentError', () => {
	it('says in words that the agent is off, and the text has a translation', () => {
		const text = agentError(new AgentApiError(0, 'network', "Cannot reach the agent at http://127.0.0.1:1. Check that it runs and allows this app's origin."));

		expect(text).toBe('The agent does not answer. Check that it is running.');
		expect((ua as Record<string, string>)[text]).toBeTruthy();
	});

	it('keeps every other message', () => {
		expect(agentError(new Error('No such project.'))).toBe('No such project.');
	});
});
