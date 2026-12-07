import { Component, inject } from '@angular/core';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { formatSize } from '../choice/choice.utils';
import { SetupService } from './setup.service';

/** First run of the desktop app: one confirmation, then wawCode, Ollama and a model are set up here. */
@Component({
	selector: 'app-setup',
	imports: [TrPipe],
	template: `
		@if (setup.visible()) {
			<div class="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-xl" role="dialog" [attr.aria-label]="'Set up wawCode on this computer' | tr">
				<div class="rounded-2xl border border-[var(--c-border)] bg-[var(--c-bg-primary)] p-4 shadow-[var(--shadow-md)]">
					<p class="text-base font-semibold text-[var(--c-text-strong)]">
						{{ 'Set up wawCode on this computer' | tr }}
					</p>
					<p class="mt-1 text-sm text-[var(--c-text)]">
						{{ 'wawCode will work here with Ollama and a model on this computer. Nothing is sent to a server.' | tr }}
					</p>

					<ul class="mt-3 flex flex-col gap-1 text-sm text-[var(--c-text)]" role="list">
						@if (setup.plan().installAgent) {
							<li [class.font-semibold]="setup.step() === 'agent'">{{ 'Install the wawCode agent' | tr }}</li>
						}
						@if (setup.plan().installOllama) {
							<li [class.font-semibold]="setup.step() === 'ollama'">
								{{ 'Install Ollama, the app that runs models on this computer' | tr }}
							</li>
						} @else if (setup.plan().startOllama) {
							<li [class.font-semibold]="setup.step() === 'ollama'">{{ 'Start Ollama' | tr }}</li>
						}
						@if (setup.plan().model; as model) {
							@if (setup.plan().downloadModel) {
								<li [class.font-semibold]="setup.step() === 'model'">
									{{ 'Download the model' | tr }}: {{ model.name }} ({{ size(model.sizeBytes) }})
									@if (setup.pull(); as pull) {
										, {{ pull.percent }}%
									}
								</li>
							}
						} @else {
							<li>{{ 'No recommended model fits this computer. Pick one later in Profile.' | tr }}</li>
						}
						<li [class.font-semibold]="setup.step() === 'connect'">
							{{ 'Start wawCode with the app and connect' | tr }}
						</li>
					</ul>

					@if (setup.error()) {
						<p class="mt-3 break-words text-sm text-red-600" role="alert">{{ setup.error() | tr }}</p>
					}

					<div class="mt-3 flex flex-wrap gap-2">
						<button
							class="theme-interactive theme-focus min-h-11 rounded-full bg-[var(--c-accent)] px-4 text-sm font-medium text-white disabled:opacity-50"
							[disabled]="setup.running()"
							(click)="setup.run()"
							type="button"
						>
							{{ setup.running() ? ('Setting up…' | tr) : setup.error() ? ('Try again' | tr) : ('Set up' | tr) }}
						</button>
						<button
							class="theme-interactive theme-focus min-h-11 rounded-full border border-[var(--c-border)] px-4 text-sm font-medium text-[var(--c-text)]"
							[disabled]="setup.running()"
							(click)="setup.dismiss()"
							type="button"
						>
							{{ 'Not now' | tr }}
						</button>
					</div>
				</div>
			</div>
		}
	`,
})
export class SetupComponent {
	protected readonly setup = inject(SetupService);
	protected readonly size = formatSize;
}
