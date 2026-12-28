import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';
import { Router } from '@angular/router';
import type { CatalogAgent, HostAgent, RecommendedModel } from '@wawjs/ai-host';
import { TranslateDirective, TranslateService } from '@wawjs/ngx-translate';
import { ButtonDirective, ConfirmService, InputComponent } from '@wawjs/ngx-ui';
import { ChoiceService } from '../../feature/choice/choice.service';
import { formatSize } from '../../feature/choice/choice.utils';
import { HostService } from '../../feature/host/host.service';

/** The providers an agent built from the CLI starter understands (<PREFIX>_PROVIDER). */
const PROVIDERS = [
	{ value: '', label: "Agent's default" },
	{ value: 'ollama', label: 'Ollama on this computer' },
];

/**
 * The agent host: install agents from the catalog or npm, run them, set their provider and keys. In
 * the desktop app it is this computer (with Ollama and the models that fit it); on a server host it is
 * the server, signed in with the host key, where the site's domain and its certificate are set too.
 * All of it runs in @wawjs/ai-host.
 */
@Component({
	imports: [ButtonDirective, InputComponent, FormField, TranslateDirective],
	templateUrl: './computer.component.html',
})
export class ComputerComponent {
	private readonly _router = inject(Router);
	private readonly _confirm = inject(ConfirmService);
	private readonly _translate = inject(TranslateService);
	private readonly _choice = inject(ChoiceService);

	protected readonly host = inject(HostService);
	protected readonly providers = PROVIDERS;
	protected readonly size = formatSize;
	/** The agent whose settings or log is open. */
	protected readonly openAgent = signal<string | null>(null);
	protected readonly log = signal<string[]>([]);
	protected readonly keyValues = signal<Record<string, string>>({});
	protected readonly connectError = signal<string | null>(null);

	protected readonly notInstalled = computed<CatalogAgent[]>(() => {
		const installed = new Set((this.host.agents() ?? []).map((agent) => agent.package));
		return (this.host.catalog() ?? []).filter((agent) => !installed.has(agent.package));
	});
	protected readonly pulls = computed(() => Object.values(this.host.pulls()));
	protected readonly canInstall = computed(() => this.host.status()?.npm.found !== false);

	private readonly _keyModel = signal({ key: '' });
	protected readonly keyForm = form(this._keyModel, (path) => {
		required(path.key, { message: 'Enter the host key.' });
	});
	protected readonly keyError = signal(false);

	private readonly _domainModel = signal({ domain: '', email: '' });
	protected readonly domainForm = form(this._domainModel, (path) => {
		required(path.domain, { message: 'Enter a domain, such as agents.example.com.' });
	});

	private readonly _packageModel = signal({ name: '' });
	protected readonly packageForm = form(this._packageModel, (path) => {
		required(path.name, { message: 'Enter an npm package name.' });
	});

	constructor() {
		void this.host.start();
	}

	protected async signIn(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		await submit(this.keyForm, async (fields) => {
			const ok = await this.host.signInToServer(fields().value().key);
			this.keyError.set(!ok);
			if (ok) {
				this.keyForm().reset({ key: '' });
				await this.host.start();
			}
			return undefined;
		});
	}

	protected signOut(): void {
		this.host.signOutOfServer();
	}

	protected async saveDomain(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		await submit(this.domainForm, async (fields) => {
			const { domain, email } = fields().value();
			if (await this.host.setDomain(domain.trim(), email.trim())) {
				this.domainForm().reset({ domain: '', email: '' });
			}
			return undefined;
		});
	}

	protected removeDomain(): void {
		const name = this.host.domain()?.name ?? '';
		this._confirm.confirm({
			header: this.t('Remove the domain?'),
			message: `${name}: ${this.t('the site stays on the server IP over HTTP, and the certificate is deleted.')}`,
			acceptLabel: this.t('Remove'),
			rejectLabel: this.t('Cancel'),
			acceptType: 'danger',
			accept: () => void this.host.removeDomain(),
		});
	}

	protected t(text: string): string {
		return this._translate.translate(text)();
	}

	/** wawCode has no API key any more; an older installation still asks for one. */
	protected keys(agent: HostAgent): string[] {
		return agent.envNeeded.filter((key) => agent.package !== '@wawjs/waw-code' || key !== 'ANTHROPIC_API_KEY');
	}

	protected envValue(agent: HostAgent, key: string): boolean {
		return agent.envSet.includes(key);
	}

	protected providerKey(agent: HostAgent): string {
		return `${agent.envPrefix}_PROVIDER`;
	}

	/** A saved provider that is not in the list, so the page does not show the default instead of it. */
	protected otherProvider(agent: HostAgent): string {
		const saved = agent.settings[this.providerKey(agent)] ?? '';

		return PROVIDERS.some((item) => item.value === saved) ? '' : saved;
	}

	protected install(agent: CatalogAgent): void {
		void this.host.install({ name: agent.name });
	}

	protected async installPackage(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		await submit(this.packageForm, async (fields) => {
			if (await this.host.install({ package: fields().value().name.trim() })) {
				this.packageForm().reset({ name: '' });
			}
			return undefined;
		});
	}

	protected async connect(agent: HostAgent): Promise<void> {
		this.connectError.set(null);
		try {
			await this._choice.useAgent({
				url: agent.url,
				token: agent.token,
				label: agent.title,
				local: true,
			});
			await this._router.navigate(['/projects']);
		} catch (error) {
			this.connectError.set(error instanceof Error ? error.message : String(error));
		}
	}

	protected toggle(agent: HostAgent): void {
		if (this.openAgent() === agent.name) {
			this.openAgent.set(null);
			return;
		}
		this.openAgent.set(agent.name);
		this.keyValues.set({});
		void this.refreshLog(agent);
	}

	protected async refreshLog(agent: HostAgent): Promise<void> {
		this.log.set(await this.host.logs(agent.name).catch(() => []));
	}

	protected setProvider(agent: HostAgent, event: Event): void {
		const value = (event.target as HTMLSelectElement).value;
		const key = this.providerKey(agent);
		void (value
			? this.host.setEnv(agent.name, { [key]: value })
			: this.host.setEnv(agent.name, {}, [key]));
	}

	protected typeKey(key: string, event: Event): void {
		const value = (event.target as HTMLInputElement).value;
		this.keyValues.update((all) => ({ ...all, [key]: value }));
	}

	protected async saveKey(agent: HostAgent, key: string): Promise<void> {
		const value = this.keyValues()[key]?.trim();
		if (value && (await this.host.setEnv(agent.name, { [key]: value }))) {
			this.keyValues.update((all) => ({ ...all, [key]: '' }));
		}
	}

	/** Ollama on another computer (OLLAMA_HOST); empty goes back to this computer. */
	protected saveOllamaHost(agent: HostAgent): void {
		const value = (
			this.keyValues()['OLLAMA_HOST'] ??
			agent.settings['OLLAMA_HOST'] ??
			''
		).trim();
		void (value
			? this.host.setEnv(agent.name, { OLLAMA_HOST: value })
			: this.host.setEnv(agent.name, {}, ['OLLAMA_HOST']));
	}

	protected removeKey(agent: HostAgent, key: string): void {
		void this.host.setEnv(agent.name, {}, [key]);
	}

	protected uninstall(agent: HostAgent): void {
		this._confirm.confirm({
			header: this.t('Remove agent?'),
			message: `${agent.title}: ${this.t('its sessions and projects stay on this computer.')}`,
			acceptLabel: this.t('Remove'),
			rejectLabel: this.t('Cancel'),
			acceptType: 'danger',
			accept: () => void this.host.uninstall(agent.name),
		});
	}

	protected installOllama(): void {
		const command = this.host.ollama()?.installCommand ?? '';
		this._confirm.confirm({
			header: this.t('Install Ollama?'),
			message: `${this.t('The app runs this command; your system may ask for permission:')} ${command}`,
			acceptLabel: this.t('Install'),
			rejectLabel: this.t('Cancel'),
			accept: () => void this.host.installOllama(),
		});
	}

	protected pull(model: RecommendedModel | { name: string; sizeBytes: number }): void {
		this._confirm.confirm({
			header: this.t('Download model?'),
			message: `${model.name}: ${formatSize(model.sizeBytes)}. ${this.t('Large downloads take a while; you can keep working.')}`,
			acceptLabel: this.t('Download'),
			rejectLabel: this.t('Cancel'),
			accept: () => void this.host.pullModel(model.name),
		});
	}

	protected removeModel(name: string): void {
		this._confirm.confirm({
			header: this.t('Delete model?'),
			message: `${name}: ${this.t('it is deleted from Ollama on this computer.')}`,
			acceptLabel: this.t('Delete'),
			rejectLabel: this.t('Cancel'),
			acceptType: 'danger',
			accept: () => void this.host.removeModel(name),
		});
	}
}
