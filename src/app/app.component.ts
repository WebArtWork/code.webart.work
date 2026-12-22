import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Component, effect, inject, PLATFORM_ID, signal } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { CanonicalService } from '@wawjs/ngx-default';
import { LanguageService } from '@wawjs/ngx-translate';
import { ButtonStylesComponent, ThemeService } from '@wawjs/ngx-ui';
import { environment } from '../environments/environment';
import { CompanySeoService } from './feature/company/company-seo.service';
import { SetupComponent } from './feature/setup/setup.component';
import { RelayApprovalsComponent } from './feature/relay/relay-approvals.component';
import { RelayHostService } from './feature/relay/relay.host.service';
import { FooterComponent } from './layouts/footer/footer.component';
import { ShellBarComponent } from './layouts/shell-bar/shell-bar.component';
import { SidebarComponent } from './layouts/sidebar/sidebar.component';
import { TopbarComponent } from './layouts/topbar/topbar.component';
import { TrPipe } from './shared/translate/tr.pipe';

/**
 * Two shells: public pages (route data `site: true`: landing, sign-in, not found) scroll like a site
 * and end with the footer; the app pages fill the screen and scroll only inside their content.
 */
@Component({
	selector: 'app-root',
	imports: [RouterOutlet, TopbarComponent, FooterComponent, SidebarComponent, ShellBarComponent, ButtonStylesComponent, TrPipe, RelayApprovalsComponent, SetupComponent],
	template: `
		<a class="skip-link" href="#main">{{ 'Skip to content' | tr }}</a>
		<wbutton-styles />
		<app-relay-approvals />
		<app-setup />
		<div class="flex" [class]="site() ? 'min-h-dvh flex-col' : 'h-dvh app-backdrop'">
			@if (!site()) {
				<app-sidebar />
			}
			<div class="flex flex-1 flex-col" [class]="site() ? '' : 'min-h-0 min-w-0'">
				@if (site()) {
					<app-topbar />
				} @else {
					<app-shell-bar />
				}
				<main
					id="main"
					class="flex flex-1 flex-col"
					[class]="site() ? '' : 'relative min-h-0 overflow-y-auto'"
					tabindex="-1"
				>
					<router-outlet />
				</main>
				@if (site()) {
					<app-footer />
				}
			</div>
		</div>
	`,
})
export class App {
	private readonly _document = inject(DOCUMENT);
	private readonly _languageService = inject(LanguageService);
	private readonly _themeService = inject(ThemeService);
	private readonly _isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

	protected readonly site = signal(true);

	constructor() {
		inject(CanonicalService).initialize();
		inject(CompanySeoService).apply();
		// Starts sharing again when it was left on in this browser.
		inject(RelayHostService);

		if (!this._isBrowser) {
			// index.html shows the startup screen only on pages that were not prerendered.
			this._document.documentElement.setAttribute('data-prerendered', '');
		}

		const router = inject(Router);
		router.events.subscribe((event) => {
			if (event instanceof NavigationEnd) {
				this.site.set(_deepest(router.routerState.snapshot.root).data['site'] === true);
			}
		});

		// Browser chrome color follows the active mode, using the page background.
		effect(() => {
			this._themeService.mode();

			if (!this._isBrowser) {
				return;
			}

			const color = getComputedStyle(this._document.documentElement)
				.getPropertyValue('--c-bg-primary')
				.trim();
			const meta = this._document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');

			if (color && meta) {
				meta.content = color;
			}
		});

		effect(() => {
			const language = this._languageService.language();
			const htmlLang =
				environment.languages.find((item) => item.code === language)?.htmlLang ?? language;

			if (htmlLang) {
				this._document.documentElement.lang = htmlLang;
			}
		});
	}
}

function _deepest(route: ActivatedRouteSnapshot): ActivatedRouteSnapshot {
	return route.firstChild ? _deepest(route.firstChild) : route;
}
