import { registerLocaleData } from '@angular/common';
import localeUk from '@angular/common/locales/uk';
import { ApplicationConfig, inject, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { AI_NGX_UA, provideAiAgent } from '@wawjs/ai-ngx';
import { buildAbsoluteUrl, buildSeoTitleSuffix, provideNgxDefaultSeo } from '@wawjs/ngx-default';
import { provideNgxCore } from '@wawjs/ngx-core';
import { provideTranslate } from '@wawjs/ngx-translate';
import { provideNgxUi, provideStartup, provideStartupTask } from '@wawjs/ngx-ui';
import { environment } from '../environments/environment';
import uaTranslations from '../i18n/ua.json';
import { routes } from './app.routes';
import { AuthService } from './feature/auth/auth.service';
import { isDesktopApp } from './feature/auth/desktop-google-auth';
import { companyProfile } from './feature/company/company.data';
import { SettingsService } from './feature/settings/settings.service';

/** How long the desktop startup screen may wait for the chat (the agent has to start first). */
const DESKTOP_STARTUP_MS = 90_000;

registerLocaleData(localeUk);

/** Dates of the framework's components follow the language saved on this device; a switch shows after a reload. */
function dateLocale(): string {
	try {
		return (localStorage.getItem('waStoretranslate.language') ?? environment.defaultLanguage) === 'ua' ? 'uk' : 'en-US';
	} catch {
		return 'uk';
	}
}

export const appConfig: ApplicationConfig = {
	providers: [
		{ provide: LOCALE_ID, useFactory: dateLocale },
		provideBrowserGlobalErrorListeners(),
		provideHttpClient(withFetch()),
		provideNgxCore({
			meta: {
				applyFromRoutes: true,
				useTitleSuffix: true,
				defaults: {
					// A page without its own title; never the app name, or it would read "<name> | <name>".
					title: 'Чат з вашим агентом',
					titleSuffix: buildSeoTitleSuffix(companyProfile),
					description: companyProfile.defaultSeo.description,
					image: buildAbsoluteUrl(
						companyProfile.siteUrl,
						companyProfile.defaultSeo.image,
					),
					robots: companyProfile.defaultSeo.robots,
				},
			},
		}),
		provideNgxDefaultSeo({
			siteUrl: companyProfile.siteUrl,
		}),
		provideNgxUi(),
		// The session page reads its id as an input.
		provideRouter(
			routes,
			withComponentInputBinding(),
			withInMemoryScrolling({
				anchorScrolling: 'enabled',
				scrollPositionRestoration: 'enabled',
			}),
		),
		provideClientHydration(withEventReplay()),
		provideTranslate({
			defaultLanguage: environment.defaultLanguage,
			languages: environment.languages,
			// English is the source text; Ukrainian is bundled (with the ai-ngx components' strings), so
			// the prerendered pages and the first screen are already translated.
			translations: { ua: { ...AI_NGX_UA, ...uaTranslations }, en: {} },
		}),
		// The agent connection (address and token) is kept in this device's storage only.
		provideAiAgent({ storageKey: environment.appId, defaultUrl: environment.defaultAgentUrl }),
		// The startup screen covers pages rendered in the browser (index.html decides) until Firebase
		// reports who is signed in, so guards never flash the sign-in page. Prerendered pages show at once.
		// The desktop app starts this computer's agent and opens the chat behind the same screen, which can
		// take longer than the default 10 s: it must not give way to the prerendered home page meanwhile.
		provideStartup({ timeout: isDesktopApp() ? DESKTOP_STARTUP_MS : 10_000 }),
		provideStartupTask('auth', () => inject(AuthService).whenReady()),
		// Theme and language follow the signed-in account (Firestore), in the browser only.
		provideStartupTask('settings', () => inject(SettingsService).start()),
	],
};
