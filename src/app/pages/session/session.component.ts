import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Session } from '@wawjs/ai-client';
import { AiAgentStore, AiChatComponent } from '@wawjs/ai-ngx';
import { TranslateDirective } from '@wawjs/ngx-translate';

/** One session of the connected agent: the chat from <ai-chat>. */
@Component({
	imports: [RouterLink, TranslateDirective, AiChatComponent],
	host: { class: 'flex min-h-0 flex-1 flex-col' },
	template: `
		<div class="mx-auto flex w-full max-w-4xl items-center gap-3 px-4 pt-4 sm:px-6">
			<a
				class="theme-focus theme-interactive round-back"
				routerLink="/projects"
				aria-hidden="true"
				tabindex="-1"
			>
				<span class="material-symbols-outlined text-[22px]" aria-hidden="true"
					>arrow_back</span
				>
			</a>
			<a
				class="theme-focus inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-[var(--c-text-strong)]"
				routerLink="/projects"
				translate
				>Projects</a
			>
			<h1 class="min-w-0 truncate text-sm font-semibold text-[var(--c-accent-text)]">
				<span aria-hidden="true">· </span>
				@if (title(); as text) {
					{{ text }}
				} @else {
					<span translate>Untitled session</span>
				}
			</h1>
		</div>
		@if (client(); as agentClient) {
			<ai-chat
				class="min-h-0 flex-1"
				[client]="agentClient"
				[sessionId]="id()"
				[agentName]="agentName()"
				(loaded)="onLoaded($event)"
			/>
		}
	`,
})
export class SessionComponent {
	/** From the route: /session/:id. */
	readonly id = input.required<string>();

	private readonly _agent = inject(AiAgentStore);

	protected readonly client = this._agent.client;
	protected readonly agentName = computed(() => this._agent.info()?.agent.name || 'Agent');
	protected readonly title = signal<string | null>(null);

	protected onLoaded(session: Session): void {
		this.title.set(session.title ?? null);
	}
}
