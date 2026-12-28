import { isPlatformBrowser } from '@angular/common';
import { computed, effect, inject, PLATFORM_ID, Service, signal, untracked } from '@angular/core';
import { LanguageService, TranslateService } from '@wawjs/ngx-translate';
import { ThemeService } from '@wawjs/ngx-ui';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { saveSettings, watchSettings } from './settings.api';
import type { AccountSettings } from './settings.interface';
import { parseSettings, settingsToWrite } from './settings.utils';

const LANGUAGES = environment.languages.map((language) => language.code);
/** How long the startup screen waits for the account's settings before the app opens anyway. */
const FIRST_LOAD_MS = 3000;

/**
 * Keeps theme and language in step with the signed-in account: the account's values are applied on
 * sign-in and whenever another device changes them, and a change made here is saved to the account.
 * Signed out, the device keeps its own choice (ThemeService and the translate store persist it).
 */
@Service()
export class SettingsService {
	private readonly _auth = inject(AuthService);
	private readonly _theme = inject(ThemeService);
	private readonly _language = inject(LanguageService);
	private readonly _translate = inject(TranslateService);
	private readonly _isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
	/** The account's settings; null until the first snapshot of the signed-in account arrives. */
	private readonly _remote = signal<AccountSettings | null>(null);
	/** Those saved in the profile; null until it has been read. */
	readonly githubAccounts = computed(() => (this._remote() ? (this._remote()!.githubAccounts ?? []) : null));
	private _stop: (() => void) | null = null;
	private _firstLoad: (() => void) | null = null;

	/** The last save failed (offline, or a rule refused it); the choice still applies on this device. */
	readonly error = signal(false);

	constructor() {
		if (!this._isBrowser) {
			return;
		}

		effect(() => {
			const uid = this._auth.account()?.uid;

			untracked(() => void this._listen(uid));
		});

		effect(() => {
			const uid = this._auth.account()?.uid;
			const remote = this._remote();
			const local: AccountSettings = {
				theme: this._theme.mode() === 'dark' ? 'dark' : 'light',
				language: this._language.language(),
			};

			if (!uid || !remote) {
				return;
			}

			const patch = settingsToWrite(local, remote);

			if (patch) {
				saveSettings(uid, patch).then(
					() => this.error.set(false),
					(error: unknown) => {
						console.error(error);
						this.error.set(true);
					},
				);
			}
		});
	}

	/** Resolves once the signed-in account's settings are applied (or nobody is signed in). */
	async start(): Promise<void> {
		if (!this._isBrowser) {
			return;
		}

		await this._auth.whenReady();

		if (!this._auth.account() || this._remote()) {
			return;
		}

		await new Promise<void>((resolve) => {
			this._firstLoad = resolve;
			setTimeout(resolve, FIRST_LOAD_MS);
		});
	}

	private async _listen(uid: string | undefined) {
		this._stop?.();
		this._stop = null;
		this._remote.set(null);

		if (!uid) {
			return;
		}

		try {
			const stop = await watchSettings(
				uid,
				(data) => void this._apply(uid, parseSettings(data, LANGUAGES)),
				(error) => {
					console.error(error);
					this._loaded();
				},
			);

			// Signed out or switched account while the SDK loaded: a newer call owns the listener.
			if (uid !== this._auth.account()?.uid) {
				stop();
				return;
			}

			this._stop = stop;
		} catch (error) {
			console.error(error);
			this._loaded();
		}
	}

	private async _apply(uid: string, settings: AccountSettings) {
		if (settings.theme && settings.theme !== this._theme.mode()) {
			this._theme.setMode(settings.theme);
		}
		if (settings.language && settings.language !== this._language.language()) {
			// Wait for it, or the save effect would see the old language and write it back.
			await this._translate.setLanguage(settings.language);
		}
		if (uid !== this._auth.account()?.uid) {
			return;
		}

		// Fields the account lacks are filled from this device by the save effect.
		this._remote.set(settings);
		this._loaded();
	}

	private _loaded() {
		this._firstLoad?.();
		this._firstLoad = null;
	}
}
