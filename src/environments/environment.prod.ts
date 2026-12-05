export const environment: {
	production: boolean;
	/**
	 * Names this app inside the shared Firestore: settings live at `agentApps/{appId}/users/{uid}`,
	 * saved agent addresses at `agentApps/{appId}/users/{uid}/agents/{agentId}`. It also names the
	 * agent connection in this device's storage. Give every app built from the starter its own id.
	 */
	appId: string;
	/** The address the connect screen suggests: `waw-code --serve` on this computer, at its default port. */
	defaultAgentUrl: string;
	defaultLanguage: string;
	languages: AppLanguage[];
	/** Public web app config of the shared Web Art Work project; access is enforced by Firebase rules. */
	firebase: {
		apiKey: string;
		authDomain: string;
		projectId: string;
		storageBucket: string;
		messagingSenderId: string;
		appId: string;
	};
} = {
	production: true,
	appId: 'waw-code',
	defaultAgentUrl: 'http://127.0.0.1:53012',
	defaultLanguage: 'ua',
	languages: [
		{
			code: 'ua',
			name: 'Ukrainian',
			nativeName: 'Українська',
			flagSrc: 'flags/ukraine.svg',
			htmlLang: 'uk',
			population: 35,
		},
		{
			code: 'en',
			name: 'English',
			nativeName: 'English',
			flagSrc: 'flags/united-kingdom.svg',
			htmlLang: 'en',
			population: 280,
		},
	],
	firebase: {
		apiKey: 'AIzaSyBm-sCDqmFwHKEta6uZmp7ILmm4Pc_CrWc',
		authDomain: 'webart-work.firebaseapp.com',
		projectId: 'webart-work',
		storageBucket: 'webart-work.firebasestorage.app',
		messagingSenderId: '393420038189',
		appId: '1:393420038189:web:855aa6acb185d884e9d8a4',
	},
};

export interface AppLanguage {
	code: string;
	name: string;
	nativeName: string;
	flagSrc: string;
	htmlLang: string;
	population: number;
}
