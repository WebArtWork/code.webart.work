import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** Where the agent is connected and where remote launch is opened. */
@Component({
	imports: [RouterLink, TrPipe],
	template: `
		<div class="app-page grid max-w-2xl gap-6">
			<h1 class="text-3xl font-semibold tracking-[-0.03em] text-[var(--c-text-strong)]">{{ 'Settings' | tr }}</h1>

			<a class="app-card theme-interactive theme-focus flex min-h-11 items-center gap-4 p-6" routerLink="/connect">
				<span class="material-symbols-outlined text-[24px]" aria-hidden="true">cable</span>
				<span class="min-w-0 flex-1">
					@if (agent(); as info) {
						<span class="block truncate font-semibold text-[var(--c-text-strong)]">{{ 'Connected agent' | tr }}: {{ info.agent.name }}</span>
						<span class="block truncate text-sm text-[var(--c-text)]">{{ info.model }}</span>
					} @else {
						<span class="block truncate font-semibold text-[var(--c-text-strong)]">{{ 'Connect an agent' | tr }}</span>
					}
				</span>
				<span class="material-symbols-outlined text-[20px]" aria-hidden="true">chevron_right</span>
			</a>

			<a class="app-card theme-interactive theme-focus flex min-h-11 items-center gap-4 p-6" routerLink="/remote">
				<span class="material-symbols-outlined text-[24px]" aria-hidden="true">devices</span>
				<span class="min-w-0 flex-1 truncate font-semibold text-[var(--c-text-strong)]">{{ 'Remote launch' | tr }}</span>
				<span class="material-symbols-outlined text-[20px]" aria-hidden="true">chevron_right</span>
			</a>
		</div>
	`,
})
export class SettingsComponent {
	protected readonly agent = inject(AiAgentStore).info;
}
