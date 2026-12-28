import type { AccountSettings } from './settings.interface';

/** Reads a settings document, keeping only fields this app understands. */
export function parseSettings(data: unknown, languages: readonly string[]): AccountSettings {
	if (!data || typeof data !== 'object') {
		return {};
	}

	const { theme, language, githubAccounts } = data as Record<string, unknown>;
	const settings: AccountSettings = {};

	if (theme === 'light' || theme === 'dark') {
		settings.theme = theme;
	}
	if (typeof language === 'string' && languages.includes(language)) {
		settings.language = language;
	}
	if (Array.isArray(githubAccounts)) {
		settings.githubAccounts = githubAccounts.filter((item) => typeof item === 'string' && !!item);
	}

	return settings;
}

/** The fields of the device's settings the account does not have yet, or null when nothing changed. */
export function settingsToWrite(
	local: AccountSettings,
	remote: AccountSettings,
): AccountSettings | null {
	const patch: AccountSettings = {};

	if (local.theme && local.theme !== remote.theme) {
		patch.theme = local.theme;
	}
	if (local.language && local.language !== remote.language) {
		patch.language = local.language;
	}

	return Object.keys(patch).length ? patch : null;
}
