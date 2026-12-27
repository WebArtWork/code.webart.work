import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { LanguageService, TranslateDirective, TranslateService } from '@wawjs/ngx-translate';
import { AvatarComponent, ButtonDirective, ThemeService } from '@wawjs/ngx-ui';
import { AuthService } from '../../feature/auth/auth.service';
import { DevicesSectionComponent } from '../../feature/relay/devices-section.component';
import { SettingsService } from '../../feature/settings/settings.service';

@Component({
	imports: [AvatarComponent, ButtonDirective, DevicesSectionComponent, TranslateDirective],
	templateUrl: './profile.component.html',
})
export class ProfileComponent {
	private readonly _router = inject(Router);
	private readonly _theme = inject(ThemeService);
	private readonly _languages = inject(LanguageService);
	private readonly _translate = inject(TranslateService);

	protected readonly auth = inject(AuthService);
	protected readonly settingsError = inject(SettingsService).error;
	protected readonly mode = computed(() => this._theme.mode() ?? 'light');
	protected readonly language = this._languages.language;
	protected readonly languages = computed(() => this._languages.languages());
	protected readonly signingOut = signal(false);
	protected setMode(mode: 'light' | 'dark') {
		this._theme.setMode(mode);
	}

	protected async setLanguage(code: string) {
		await this._translate.setLanguage(code);
	}

	protected async signOut() {
		this.signingOut.set(true);

		try {
			await this.auth.signOut();
			await this._router.navigate(['/auth']);
		} finally {
			this.signingOut.set(false);
		}
	}
}
