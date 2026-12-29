import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AgentApiError, type Session } from '@wawjs/ai-client';
import { AiAgentStore, AiChatComponent } from '@wawjs/ai-ngx';
import { LanguageService } from '@wawjs/ngx-translate';
import { showApprovals } from '../../feature/approval/approval-scroll';
import { AttachComponent } from '../../feature/attach/attach.component';
import { AttachService } from '../../feature/attach/attach.service';
import { PreviewService } from '../../feature/preview/preview.service';
import { showReplies } from '../../feature/reply/reply.view';
import { SessionTitleComponent } from '../../feature/session-names/session-title.component';
import { agentLabel } from '../../feature/relay/model-label';
import { realModel } from '../../feature/tasks/worker';
import { activityOf, whenLabel } from '../../feature/shell/shell.model';
import { ShellService } from '../../feature/shell/shell.service';
import { FirstMessageService } from '../../feature/tasks/first-message.service';
import { TrPipe } from '../../shared/translate/tr.pipe';

/**
 * One session of the connected agent: the chat in the middle, and on the side what matters about
 * it: the agent and its model, the session, what the agent did, and what it may do.
 */
@Component({
	imports: [AiChatComponent, AttachComponent, RouterLink, SessionTitleComponent, TrPipe],
	host: { class: 'flex min-h-0 flex-1' },
	template: `
		<section class="flex min-w-0 flex-1 flex-col">
			<header class="flex shrink-0 items-center gap-2 border-b border-[var(--c-border)] px-4 py-2">
				<app-session-title [sessionId]="id()" [title]="title() ?? ''" [agent]="agentTitle()" />
				<button
					class="theme-interactive theme-focus inline-flex h-10 w-10 items-center justify-center rounded-xl text-[var(--c-text)] hover:bg-[var(--c-bg-tertiary)]"
					[attr.aria-label]="(panel() ? 'Hide details' : 'Show details') | tr"
					[attr.aria-expanded]="panel()"
					(click)="togglePanel()"
					type="button"
				>
					<span class="material-symbols-outlined text-[22px]" aria-hidden="true">right_panel_{{ panel() ? 'close' : 'open' }}</span>
				</button>
				@if (column()) {
					<!-- Back to the project alone; a narrow screen has its own link above. -->
					<a
						class="theme-interactive theme-focus inline-flex h-10 w-10 items-center justify-center rounded-xl text-[var(--c-text)] hover:bg-[var(--c-bg-tertiary)] max-lg:hidden"
						[attr.aria-label]="'Close' | tr"
						routerLink="../.."
					>
						<span class="material-symbols-outlined text-[22px]" aria-hidden="true">close</span>
					</a>
				}
			</header>
			@if (missing()) {
				<div class="m-auto flex max-w-md flex-col items-center gap-4 p-6 text-center" role="alert">
					<p class="text-[var(--c-text-strong)]">{{ 'This session is no longer on the agent. It may have been deleted.' | tr }}</p>
					<a class="theme-interactive theme-focus inline-flex min-h-11 items-center rounded-xl bg-[var(--c-accent)] px-4 text-sm font-medium text-white" routerLink="/projects">{{ 'All sessions' | tr }}</a>
				</div>
			} @else if (chatClient(); as agentClient) {
				<ai-chat
					class="mx-auto min-h-0 w-full max-w-3xl flex-1"
					[client]="agentClient"
					[sessionId]="id()"
					[agentName]="agentName()"
					(loaded)="onLoaded($event)"
					(turnEnded)="reload()"
				/>
				@if (attach.available()) {
					<app-attach [chat]="host" />
				}
			}
		</section>

		@if (panel()) {
			<aside
				class="fixed inset-y-0 right-0 z-30 flex w-80 max-w-[90vw] flex-col gap-4 overflow-y-auto border-l border-[var(--c-border)] bg-[var(--c-bg-secondary)] p-4 shadow-[var(--shadow-md)]"
				[class]="column() ? '' : 'xl:static xl:z-auto xl:shadow-none'"
				[attr.aria-label]="'Details' | tr"
			>
				<div class="flex items-center justify-between" [class.xl:hidden]="!column()">
					<h2 class="text-sm font-semibold text-[var(--c-text-strong)]">{{ 'Details' | tr }}</h2>
					<button
						class="theme-interactive theme-focus inline-flex h-9 w-9 items-center justify-center rounded-xl hover:bg-[var(--c-bg-tertiary)]"
						[attr.aria-label]="'Hide details' | tr"
						(click)="togglePanel()"
						type="button"
					>
						<span class="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
					</button>
				</div>

				<section class="panel-block">
					<h2 class="panel-title">{{ 'Agent' | tr }}</h2>
					@if (info(); as agent) {
						<p class="font-medium text-[var(--c-text-strong)]">{{ agent.agent.name }} <span class="app-hint">{{ agent.agent.version }}</span></p>
						<dl class="panel-list">
							<dt>{{ 'Model' | tr }}</dt>
							<dd class="mono">{{ session()?.model || agent.model }}</dd>
							<dt>{{ 'Address' | tr }}</dt>
							<dd class="mono break-all">{{ address() }}</dd>
						</dl>
					}
				</section>

				<section class="panel-block">
					<h2 class="panel-title">{{ 'Session' | tr }}</h2>
					@if (session(); as current) {
						<dl class="panel-list">
							<dt>{{ 'Project' | tr }}</dt>
							<dd>{{ projectName() || ('No project' | tr) }}</dd>
							<dt>{{ 'Messages' | tr }}</dt>
							<dd>{{ current.messages.length }}</dd>
							<dt>{{ 'Started' | tr }}</dt>
							<dd>{{ when(current.createdAt) }}</dd>
							<dt>{{ 'Updated' | tr }}</dt>
							<dd>{{ when(current.updatedAt) }}</dd>
						</dl>
					} @else {
						<p class="app-hint">{{ 'Loading…' | tr }}</p>
					}
				</section>

				<section class="panel-block">
					<h2 class="panel-title">{{ 'What the agent did' | tr }}</h2>
					@for (item of activity(); track item.callId) {
						<div class="panel-activity">
							<span
								class="material-symbols-outlined mt-0.5 text-[18px]"
								[class.text-red-600]="item.state === 'error'"
								[class.text-[var(--c-success-text)]]="item.state === 'done'"
								aria-hidden="true"
								>{{ item.state === 'error' ? 'error' : item.state === 'done' ? 'check_circle' : 'pending' }}</span
							>
							<div class="min-w-0">
								<p class="mono truncate text-[var(--c-text-strong)]">{{ item.tool }}</p>
								@if (item.summary) {
									<p class="app-hint truncate">{{ item.summary }}</p>
								}
							</div>
						</div>
					} @empty {
						<p class="app-hint">{{ 'Nothing yet. Tool calls appear here.' | tr }}</p>
					}
				</section>

				@if (access().length) {
					<section class="panel-block">
						<h2 class="panel-title">{{ 'What it may do' | tr }}</h2>
						<ul class="flex flex-wrap gap-1.5">
							@for (kind of access(); track kind.name) {
								<li class="app-badge" [class.app-badge--warning]="kind.asks">{{ kind.label | tr }}</li>
							}
						</ul>
						<p class="app-hint">{{ 'Highlighted kinds wait for your Approve.' | tr }}</p>
					</section>
				}

				<section class="panel-block">
					<h2 class="panel-title">{{ 'Preview' | tr }}</h2>
					<form class="flex items-center gap-1" (submit)="savePort($event)">
						<input
							class="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-primary)] px-3 text-sm outline-none"
							type="text"
							inputmode="numeric"
							placeholder="4200"
							[value]="preview.port() ?? ''"
							[attr.aria-label]="'Port of the project' | tr"
						/>
						<button class="app-badge" type="submit">{{ 'Save' | tr }}</button>
					</form>
					@if (portError()) {
						<p class="app-hint" role="alert">{{ 'Not a port: use a number from 1 to 65535.' | tr }}</p>
					}
					@if (preview.url(); as link) {
						<div class="flex items-center gap-2">
							<a class="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--c-primary)]" [href]="link" target="_blank" rel="noopener">{{ link }}</a>
							<button class="app-badge" type="button" (click)="copyLink(link)">{{ copied() ? ('Copied' | tr) : ('Copy' | tr) }}</button>
						</div>
					}
					<p class="app-hint">{{ 'Type the port of the running project: the address on your Wi-Fi is made for you, so it opens on a phone too.' | tr }}</p>
				</section>
			</aside>
		}
	`,
	styles: `
		.panel-block {
			display: flex;
			flex-direction: column;
			gap: 0.5rem;
			font-size: 0.875rem;
		}
		.panel-title {
			font-size: 0.75rem;
			font-weight: 600;
			letter-spacing: 0.06em;
			text-transform: uppercase;
			color: var(--c-text-muted);
		}
		.panel-list {
			display: grid;
			grid-template-columns: auto 1fr;
			gap: 0.25rem 0.75rem;
		}
		.panel-list dt {
			color: var(--c-text-muted);
		}
		.panel-list dd {
			min-width: 0;
			text-align: right;
			color: var(--c-text-strong);
		}
		.panel-activity {
			display: flex;
			gap: 0.5rem;
			padding: 0.375rem 0;
			border-bottom: 1px solid var(--c-border);
		}
	`,
})
export class SessionComponent {
	/** From the route: /session/:id, or /project/:id/session/:id. */
	readonly id = input.required<string>();
	/** Beside a project (route data): the details lie over the page and start closed, as the chat has less room. */
	readonly column = input(false);

	protected readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
	private readonly _agent = inject(AiAgentStore);
	private readonly _first = inject(FirstMessageService);
	private readonly _languages = inject(LanguageService);

	protected readonly preview = inject(PreviewService);
	protected readonly portError = signal(false);
	protected readonly copied = signal(false);

	protected readonly shell = inject(ShellService);
	private readonly _columnPanel = signal(false);
	protected readonly panel = computed(() => (this.column() ? this._columnPanel() : this.shell.panel()));
	protected readonly client = this._agent.client;
	protected readonly attach = inject(AttachService);
	/** The same client, that sends attachments along. */
	protected readonly chatClient = computed(() => {
		const client = this.client();

		return client ? this.attach.wrap(client) : null;
	});
	protected readonly info = this._agent.info;
	protected readonly agentName = computed(() => this._agent.info()?.agent.name || 'Agent');
	/** With the model of this session, or the agent's own when the session has none. */
	protected readonly agentTitle = computed(() => agentLabel(this.info()?.agent.name ?? '', realModel(this.session()?.model ?? '', this.info()?.model)));
	protected readonly session = signal<Session | null>(null);
	/** The agent has no such session: it was deleted, maybe on another device, or the link is old. */
	protected readonly missing = signal(false);
	/** The agent's own name for it. The sidebar's list knows a new one first. */
	protected readonly title = computed(() => this.shell.sessions().find((item) => item.id === this.id())?.title ?? this.session()?.title ?? null);
	protected readonly activity = computed(() => activityOf(this.session()));
	protected readonly projectName = computed(() => {
		const projectId = this.session()?.projectId;

		return projectId ? this.shell.projects().find((project) => project.id === projectId)?.name : '';
	});
	/** Only the host of the saved address: the token never shows. */
	protected readonly address = computed(() => {
		const url = this._agent.connection()?.url ?? '';

		try {
			return new URL(url).host;
		} catch {
			return url;
		}
	});
	/** The kinds of access the agent's tools have, and which of them wait for an approval. */
	protected readonly access = computed(() => {
		const labels: Record<string, string> = {
			read: 'Reading files',
			write: 'Writing files',
			delete: 'Deleting files',
			execute: 'Running commands',
			network: 'Network',
		};
		const kinds = new Set<string>();

		for (const tool of this._agent.info()?.tools ?? []) {
			for (const kind of tool.access) {
				kinds.add(kind);
			}
		}

		return [...kinds].map((name) => ({ name, label: labels[name] ?? name, asks: name !== 'read' && name !== 'network' }));
	});

	constructor() {
		const destroyed = inject(DestroyRef);

		afterNextRender(() => {
			destroyed.onDestroy(showReplies(this.host));
			destroyed.onDestroy(showApprovals(this.host));
		});

		// A new session in the sidebar: forget the last one at once, then load this one.
		effect(() => {
			this.id();
			untracked(() => {
				this.session.set(null);
				this.missing.set(false);
			});
		});

		// Only a session that the list does not have is asked for: a new one gets into the list a moment later.
		effect(() => {
			const id = this.id();

			if (this.shell.loaded() && !this.shell.sessions().some((item) => item.id === id)) {
				untracked(() => void this._checkMissing(id));
			}
		});
	}

	protected togglePanel(): void {
		if (this.column()) {
			this._columnPanel.update((open) => !open);
		} else {
			this.shell.togglePanel();
		}
	}

	private async _checkMissing(id: string): Promise<void> {
		try {
			await this.client()?.getSession(id);
		} catch (error) {
			if (error instanceof AgentApiError && error.status === 404 && this.id() === id) {
				this.missing.set(true);
			}
		}
	}

	protected onLoaded(session: Session): void {
		this.session.set(session);
		void this._first.send(session.id, this.host, () => this.id() === session.id && this.host.isConnected);
	}

	/** After a turn: the agent wrote more messages and maybe a title; the panel and the sidebar follow. */
	protected async reload(): Promise<void> {
		const client = this.client();

		if (!client) {
			return;
		}

		try {
			this.session.set(await client.getSession(this.id()));
		} catch {
			// The panel keeps what it had.
		}

		void this.shell.refresh();
	}

	protected when(iso: string): string {
		return whenLabel(iso, new Date(), this._languages.language());
	}

	protected savePort(event: Event) {
		event.preventDefault();

		const input = (event.target as HTMLFormElement).querySelector('input');

		this.portError.set(!this.preview.setPort(input?.value ?? ''));
		void this.preview.refreshHost();
	}

	protected async copyLink(link: string) {
		try {
			await navigator.clipboard.writeText(link);
			this.copied.set(true);
			setTimeout(() => this.copied.set(false), 1500);
		} catch {
			// The clipboard can be blocked: the link stays on screen to copy by hand.
		}
	}
}
