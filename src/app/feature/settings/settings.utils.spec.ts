import { parseSettings, settingsToWrite } from './settings.utils';

describe('account settings', () => {
	const languages = ['ua', 'en'];

	it('reads only known themes and languages', () => {
		expect(parseSettings({ theme: 'dark', language: 'en', updatedAt: 1 }, languages)).toEqual({
			theme: 'dark',
			language: 'en',
		});
		expect(parseSettings({ theme: 'blue', language: 'de', token: 'x' }, languages)).toEqual({});
		expect(parseSettings(null, languages)).toEqual({});
		expect(parseSettings('dark', languages)).toEqual({});
	});

	it('writes only what the account lacks or has different', () => {
		expect(settingsToWrite({ theme: 'dark', language: 'ua' }, {})).toEqual({
			theme: 'dark',
			language: 'ua',
		});
		expect(
			settingsToWrite({ theme: 'dark', language: 'ua' }, { theme: 'dark', language: 'en' }),
		).toEqual({
			language: 'ua',
		});
		expect(
			settingsToWrite({ theme: 'light', language: 'en' }, { theme: 'light', language: 'en' }),
		).toBeNull();
		expect(settingsToWrite({}, { theme: 'light' })).toBeNull();
	});
});
