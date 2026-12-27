import { describe, expect, it } from 'vitest';
import { ISSUE_STATE_LABELS, ISSUE_STATES, issueKey, toIssueState } from './issue-state.utils';

describe('issue states', () => {
	it('starts every issue as new', () => {
		expect(toIssueState(undefined)).toBe('new');
		expect(toIssueState('broken')).toBe('new');
		expect(toIssueState('testing')).toBe('testing');
	});

	it('names every state', () => {
		expect(ISSUE_STATES.map((state) => ISSUE_STATE_LABELS[state]).every(Boolean)).toBe(true);
	});

	it('keys an issue by its repository and number, whatever the case of the name', () => {
		expect(issueKey('WebArtWork/code.webart.work', 7)).toBe('webartwork~code.webart.work~7');
	});
});
