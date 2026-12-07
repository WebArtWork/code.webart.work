import { isPlatformBrowser } from '@angular/common';
import { computed, effect, inject, PLATFORM_ID, Service, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { ChoiceService } from '../choice/choice.service';
import { HostService } from '../host/host.service';
import { planSetup, setupEnv, SETUP_AGENT } from './setup.model';

export type SetupStep = 'agent' | 'ollama' | 'model' | 'connect';

/**
 * First run of the desktop app: installs wawCode, Ollama and the model that fits this computer, makes
 * wawCode use that Ollama (never a server), starts it with the app and connects. The person confirms
 * once, after seeing what will be installed and how much will be downloaded.
 */
@Service()
export class SetupService {
	private readonly _auth = inject(AuthService);
	private readonly _host = inject(HostService);
	private readonly _choice = inject(ChoiceService);
	private readonly _router = inject(Router);
	private readonly _browser = isPlatformBrowser(inject(PLATFORM_ID));
	private readonly _key = `${environment.appId}.setup.dismissed`;

	readonly running = signal(false);
	readonly step = signal<SetupStep | null>(null);
	readonly error = signal('');
	readonly finished = signal(false);
	readonly dismissed = signal(this._read() === '1');

	readonly plan = computed(() => planSetup(this._host.agents() ?? [], this._host.ollama()));
	/** The model's download, while it runs. */
	readonly pull = computed(() => {
		const name = this.plan().model?.name;

		return name ? (this._host.pulls()[name] ?? null) : null;
	});
	/** Only in the desktop app, for a signed-in person, until wawCode is installed. */
	readonly visible = computed(
		() =>
			this._host.available &&
			!!this._auth.account() &&
			this._host.agents() !== null &&
			this._host.ollama() !== null &&
			!this.dismissed() &&
			!this.finished() &&
			(this.running() || this.plan().installAgent),
	);

	constructor() {
		if (!this._browser || !this._host.available) {
			return;
		}

		let started = false;

		effect(() => {
			if (this._auth.account() && !started) {
				started = true;
				untracked(() => void this._host.start());
			}
		});
	}

	dismiss(): void {
		this.dismissed.set(true);
		this._write('1');
	}

	async run(): Promise<void> {
		if (this.running()) {
			return;
		}

		this.running.set(true);
		this.error.set('');

		try {
			const plan = this.plan();
			const host = this._host;
			const check = (ok: boolean, fallback: string) => {
				if (!ok) {
					throw new Error(host.error() || fallback);
				}
			};

			this.step.set('agent');

			if (plan.installAgent) {
				check(await host.install({ name: SETUP_AGENT }), 'Could not install wawCode.');
			}

			this.step.set('ollama');

			if (plan.installOllama) {
				check(await host.installOllama(), 'Could not install Ollama.');
			}

			if (!host.ollama()?.running) {
				check(await host.startOllama(), 'Could not start Ollama.');
			}

			this.step.set('model');
			await host.reloadOllama();

			const state = host.ollama();
			const recommended = state?.recommended ?? [];
			const model = recommended.find((item) => item.downloaded) ?? recommended[0] ?? null;

			if (model && !model.downloaded) {
				await host.pullModel(model.name);
				await host.reloadOllama();

				if (!host.ollama()?.models.some((item) => item.id === model.name)) {
					throw new Error(host.error() || 'The model did not download.');
				}
			}

			this.step.set('connect');

			const env = setupEnv(model);

			check(await host.setEnv(SETUP_AGENT, env.set, env.unset), 'Could not set up wawCode.');

			let agent = host.agents()?.find((item) => item.name === SETUP_AGENT);

			if (agent && !agent.running) {
				check(await host.startAgent(SETUP_AGENT), 'Could not start wawCode.');
				agent = host.agents()?.find((item) => item.name === SETUP_AGENT);
			}

			if (!agent?.running) {
				throw new Error(agent?.error || 'wawCode did not start.');
			}

			await host.setAutostart(SETUP_AGENT, true);
			await this._choice.useAgent({ url: agent.url, token: agent.token, label: agent.title, local: true });
			this.finished.set(true);
			await this._router.navigate(['/projects']);
		} catch (error) {
			this.error.set(error instanceof Error ? error.message : String(error));
		} finally {
			this.running.set(false);
			this.step.set(null);
		}
	}

	private _read(): string {
		try {
			return this._browser ? (localStorage.getItem(this._key) ?? '') : '';
		} catch {
			return '';
		}
	}

	private _write(value: string): void {
		try {
			localStorage.setItem(this._key, value);
		} catch {
			// Storage can be blocked; the choice holds until the app closes.
		}
	}
}
