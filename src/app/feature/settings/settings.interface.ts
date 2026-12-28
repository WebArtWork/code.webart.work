export type ThemeMode = 'light' | 'dark';

/**
 * Settings that follow the Google account to every device, stored at `agentApps/{appId}/users/{uid}`.
 * A new field needs a Firestore rule change first (webart.work, firestore.rules).
 */
export interface AccountSettings {
	theme?: ThemeMode;
	/** A language code of environment.languages, such as `ua` or `en`. */
	language?: string;
	/** The GitHub organizations and profiles whose repositories are offered for personal projects. */
	githubAccounts?: string[];
}
