import { isPlatformBrowser } from '@angular/common';
import { computed, effect, inject, PLATFORM_ID, Service, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { ChoiceService } from '../choice/choice.service';
import { HostService } from '../host/host.service';
import { StartService } from '../start/start.service';
import { chooseModel, planSetup, setupEnv, SETUP_AGENT, type SetupPlan } from './setup.model';

export type SetupStep = 'agent' | 'ollama' | 'model' | 'connect';

/**
 * First run of the desktop app: installs wawCode and Ollama, uses a model that is already on this
 * computer or downloads the one that fits it best, makes wawCode use that Ollama (never a server),
 * starts it with the app and connects. It starts by itself after the first sign-in, once; the card
 * only shows the progress, and "Try again" is there when a step fails.
 */
@Service()
export class SetupService {
	private readonly _auth = inject(AuthService);
	private readonly _host = inject(HostService);
	private readonly _choice = inject(ChoiceService);
	private readonly _router = inject(Router);
	private readonly _start = inject(StartService);
	private readonly _browser = isPlatformBrowser(inject(PLATFORM_ID));
	private readonly _key = `${environment.appId}.setup.dismissed`;
	private readonly _autoKey = `${environment.appId}.setup.started`;
	/** What the run set out to do, kept so the list does not shrink while steps finish. */
	private readonly _snapshot = signal<SetupPlan | null>(null);

	readonly running = signal(false);
	readonly step = signal<SetupStep | null>(null);
	readonly error = signal('');
	readonly finished = signal(false);
	readonly dismissed = signal(this._read() === '1');

	readonly plan = computed(() => planSetup(this._host.agents() ?? [], this._host.ollama()));
	/** The plan the card shows: the one the run started with, while it runs. */
	readonly shown = computed(() => this._snapshot() ?? this.plan());
	/** The model's download, while it runs. */
	readonly pull = computed(() => {
		const name = this.shown().model?.name;

		return name ? (this._host.pulls()[name] ?? null) : null;
	});
	/** Only in the desktop app, for a signed-in person, until wawCode is installed. */
	readonly visible = computed(
		() =>
			this._host.desktop &&
			!!this._auth.account() &&
			this._host.agents() !== null &&
			this._host.ollama() !== null &&
			!this.dismissed() &&
			!this.finished() &&
			(this.running() || !!this.error() || this.plan().installAgent),
	);

	constructor() {
		if (!this._browser || !this._host.desktop) {
			return;
		}

		let started = false;

		effect(() => {
			if (this._auth.account() && !started) {
				started = true;
				untracked(() => void this._host.start());
			}
		});

		// First run: start by itself, once. A failed run stays on screen with "Try again".
		effect(() => {
			if (this.visible() && !this.running() && !this.error() && this._read(this._autoKey) !== '1') {
				untracked(() => {
					this._write('1', this._autoKey);
					void this.run();
				});
			}
		});
	}

	dismiss(): void {
		this.dismissed.set(true);
		this._write('1', this._key);
	}

	async run(): Promise<void> {
		if (this.running()) {
			return;
		}

		this.running.set(true);
		this.error.set('');
		this._snapshot.set(this.plan());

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

			const model = chooseModel(host.ollama());

			if (model && !model.downloaded) {
				await host.pullModel(model.name);
				// The host returns at once; the download ends when its progress entry goes away.
				while (host.pulls()[model.name]) {
					await new Promise((resolve) => setTimeout(resolve, 500));
				}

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
			await this._router.navigateByUrl((await this._start.chatPath()) ?? '/projects');
		} catch (error) {
			this.error.set(error instanceof Error ? error.message : String(error));
		} finally {
			this.running.set(false);
			this.step.set(null);
			this._snapshot.set(null);
		}
	}

	private _read(key = this._key): string {
		try {
			return this._browser ? (localStorage.getItem(key) ?? '') : '';
		} catch {
			return '';
		}
	}

	private _write(value: string, key: string): void {
		try {
			localStorage.setItem(key, value);
		} catch {
			// Storage can be blocked; the choice holds until the app closes.
		}
	}
}
