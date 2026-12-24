import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LanguageService, TranslateDirective, TranslateService } from '@wawjs/ngx-translate';
import { AvatarComponent, ButtonDirective, ThemeService } from '@wawjs/ngx-ui';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { AuthService } from '../../feature/auth/auth.service';
import { ChoiceService } from '../../feature/choice/choice.service';
import { formatSize } from '../../feature/choice/choice.utils';
import { HostService } from '../../feature/host/host.service';
import { SettingsService } from '../../feature/settings/settings.service';
import { agentError } from '../../shared/agent-error/agent-error';

@Component({
	imports: [RouterLink, AvatarComponent, ButtonDirective, TranslateDirective],
	templateUrl: './profile.component.html',
})
export class ProfileComponent {
	private readonly _router = inject(Router);
	private readonly _theme = inject(ThemeService);
	private readonly _languages = inject(LanguageService);
	private readonly _translate = inject(TranslateService);

	protected readonly auth = inject(AuthService);
	protected readonly agent = inject(AiAgentStore);
	protected readonly settingsError = inject(SettingsService).error;
	protected readonly mode = computed(() => this._theme.mode() ?? 'light');
	protected readonly language = this._languages.language;
	protected readonly languages = computed(() => this._languages.languages());
	protected readonly signingOut = signal(false);
	protected readonly forgotten = signal(false);
	protected readonly choice = inject(ChoiceService);
	protected readonly host = inject(HostService);
	protected readonly switching = signal(false);
	protected readonly switchError = signal<string | null>(null);
	protected readonly size = formatSize;
	protected readonly localLabel = this._translate.translate('on this computer');
	protected readonly defaultLabel = this._translate.translate("Agent's default");
	/** The models besides the default, which the first option already names. */
	protected readonly otherModels = computed(() => {
		const list = this.choice.models();
		return list ? list.models.filter((model) => model.id !== list.default) : [];
	});

	constructor() {
		void this.host.start();
	}

	protected async useAgent(event: Event) {
		const url = (event.target as HTMLSelectElement).value;
		const option = this.choice.options().find((item) => item.url === url);
		if (!option) {
			return;
		}
		this.switching.set(true);
		this.switchError.set(null);
		try {
			await this.choice.useAgent(option);
		} catch (error) {
			this.switchError.set(agentError(error));
		} finally {
			this.switching.set(false);
		}
	}

	protected setModel(event: Event) {
		this.choice.setModel((event.target as HTMLSelectElement).value);
	}

	protected setMode(mode: 'light' | 'dark') {
		this._theme.setMode(mode);
	}

	protected async setLanguage(event: Event) {
		await this._translate.setLanguage((event.target as HTMLSelectElement).value);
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

	protected forget() {
		this.agent.forget();
		this.forgotten.set(true);
	}
}
