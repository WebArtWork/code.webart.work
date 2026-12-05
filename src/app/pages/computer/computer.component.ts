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
	{ value: 'anthropic', label: 'Claude (Anthropic API key)' },
	{ value: 'ollama', label: 'Ollama on this computer' },
];

/**
 * The desktop app as an agent host: install agents from the catalog or npm, run them, set their
 * provider and keys, and install Ollama with the models that fit this computer. All of it runs in the
 * app's main process through @wawjs/ai-host.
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

	private readonly _packageModel = signal({ name: '' });
	protected readonly packageForm = form(this._packageModel, (path) => {
		required(path.name, { message: 'Enter an npm package name.' });
	});

	constructor() {
		void this.host.start();
	}

	protected t(text: string): string {
		return this._translate.translate(text)();
	}

	protected envValue(agent: HostAgent, key: string): boolean {
		return agent.envSet.includes(key);
	}

	protected providerKey(agent: HostAgent): string {
		return `${agent.envPrefix}_PROVIDER`;
	}

	protected install(agent: CatalogAgent): void {
		void this.host.install({ name: agent.name });
	}

	protected async installPackage(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		await submit(this.packageForm, async (fields) => {
			if (await this.host.install({ package: fields().value().name.trim() })) {
				this._packageModel.set({ name: '' });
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
