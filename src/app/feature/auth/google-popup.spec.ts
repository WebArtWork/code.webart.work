import { describe, expect, it } from 'vitest';
import { googleParameters } from './google-popup';

describe('googleParameters', () => {
	it('names the signed-in account, so Google does not ask which one', () => {
		expect(googleParameters('ann@example.com')).toEqual({ login_hint: 'ann@example.com' });
	});

	it('lets the person choose without one', () => {
		expect(googleParameters()).toEqual({ prompt: 'select_account' });
		expect(googleParameters('')).toEqual({ prompt: 'select_account' });
	});
});
