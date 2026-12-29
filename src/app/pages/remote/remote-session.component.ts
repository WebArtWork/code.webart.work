import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { compactInput } from '@wawjs/ai-client';
import { agentLabel } from '../../feature/relay/model-label';
import { commandOutcome, isOnline, MAX_PROMPT, transcriptFromLog, turnRunning, visibleItems, type LogEntry } from '../../feature/relay/relay.model';
import { MAX_SHARED_PROMPT, parseSharedId } from '../../feature/relay/relay.shared';
import { RelayRemoteService } from '../../feature/relay/relay.remote.service';
import { ReplyDirective } from '../../feature/reply/reply.view';
import { SessionTitleComponent } from '../../feature/session-names/session-title.component';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** A session that runs on another device: its log arrives live, a prompt goes back as a command. */
@Component({
	imports: [ReplyDirective, RouterLink, SessionTitleComponent, TrPipe],
	host: { '[class]': "column() ? 'flex min-h-0 flex-1 flex-col' : ''" },
	template: `
		@if (column()) {
			<header class="flex shrink-0 items-center gap-1 border-b border-[var(--c-border)] px-4 py-2">
				<app-session-title [sessionId]="sessionId()" [title]="title()" [agent]="deviceLabel()" />
				<!-- Back to the project alone; a narrow screen has its own link above. -->
				<a class="theme-interactive theme-focus inline-flex h-10 w-10 items-center justify-center rounded-xl max-lg:hidden" routerLink="../../.." [attr.aria-label]="'Close' | tr">
					<span class="material-symbols-outlined text-[22px]" aria-hidden="true">close</span>
				</a>
			</header>
		}
		<div class="flex flex-col gap-4" [class]="column() ? 'min-h-0 flex-1 overflow-y-auto px-4 pt-6' : 'app-page max-w-4xl'">
			@if (!column()) {
				<a class="text-sm underline" routerLink="/projects">{{ 'Projects' | tr }}</a>
			}

			<div class="flex flex-col gap-3" aria-live="polite">
				@for (item of items(); track item.key) {
					@switch (item.kind) {
						@case ('user') {
							<p class="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl bg-[var(--c-accent)] px-4 py-2 text-white">
								{{ item.text }}
							</p>
						}
						@case ('text') {
							<div class="max-w-[85%] rounded-2xl bg-[var(--c-bg-secondary)] px-4 py-2" [appReply]="item.text"></div>
						}
						@case ('tool') {
							<div class="rounded-xl border border-[var(--c-border)] px-3 py-2 text-sm">
								<p class="font-medium">{{ item.tool }}</p>
								<p class="break-words opacity-80">{{ compact(item.input) }}</p>
								@if (item.approval?.state === 'waiting') {
									@if (!canApprove()) {
										<p class="mt-1">{{ 'Waiting for approval on the computer that runs the agent' | tr }}</p>
									} @else if (answered().has(item.callId)) {
										<p class="mt-1" role="status">{{ 'Answer sent' | tr }}</p>
									} @else {
										<p class="mt-1">{{ 'The agent asks to do this.' | tr }}</p>
										<div class="mt-2 flex flex-wrap gap-2">
											<button class="theme-interactive theme-focus min-h-11 rounded-full bg-[var(--c-accent)] px-5 text-sm font-medium text-white" (click)="answer(item.callId, 'approve')" type="button">{{ 'Approve' | tr }}</button>
											<button class="theme-interactive theme-focus min-h-11 rounded-full border border-[var(--c-border)] px-5 text-sm font-medium" (click)="answer(item.callId, 'deny')" type="button">{{ 'Deny' | tr }}</button>
										</div>
									}
								}
								@if (item.result; as result) {
									<pre
										class="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs"
										[class.text-red-600]="result.isError"
										>{{ result.output }}</pre
									>
								}
							</div>
						}
						@case ('error') {
							<p class="text-sm text-red-600" role="alert">{{ item.message | tr }}</p>
						}
						@case ('stop') {
							<p class="text-sm opacity-80">{{ 'The turn did not finish' | tr }}</p>
						}
					}
				} @empty {
					<p class="text-sm">{{ loaded() ? ('Write the first prompt below.' | tr) : ('Loading…' | tr) }}</p>
				}
			</div>

			@if (shared()) {
				<p class="text-sm text-[var(--c-text-muted)]">{{ 'This model runs on the computer of another member, who can read this session. It has no files, commands or internet.' | tr }}</p>
			}

			@if (!hostOnline()) {
				<p class="text-sm" role="status">
					{{ 'This device is offline. A prompt will run when it is back.' | tr }}
				</p>
			}

			@if (notice()) {
				<p class="text-sm" role="status">{{ notice() | tr }}</p>
			}

			@if (failure()) {
				<p class="text-sm text-red-600" role="alert">{{ failure() | tr }}</p>
			}

			<form class="sticky bottom-0 flex flex-col gap-2 bg-[var(--c-bg-primary)] pb-3" (submit)="send($event)">
				<textarea
					class="theme-focus min-h-24 rounded-2xl border border-[var(--c-border)] bg-[var(--c-bg-secondary)] p-3"
					[value]="draft()"
					(input)="draft.set($any($event.target).value)"
					[attr.maxlength]="max()"
					[attr.aria-label]="'Prompt' | tr"
				></textarea>
				<div class="flex gap-2">
					<button
						class="theme-interactive theme-focus min-h-11 rounded-full bg-[var(--c-accent)] px-5 text-sm font-medium text-white disabled:opacity-50"
						[disabled]="!draft().trim() || sending() || running()"
						type="submit"
					>
						{{ 'Send' | tr }}
					</button>
					@if (running()) {
						<button
							class="theme-interactive theme-focus min-h-11 rounded-full border border-[var(--c-border)] px-5 text-sm font-medium"
							(click)="stop()"
							type="button"
						>
							{{ 'Stop' | tr }}
						</button>
					}
				</div>
			</form>
		</div>
	`,
})
export class RemoteSessionComponent {
	private readonly _remote = inject(RelayRemoteService);
	private readonly _commandStops = new Set<() => void>();

	/** Route parameters, bound by withComponentInputBinding. */
	readonly deviceId = input.required<string>();
	readonly sessionId = input.required<string>();

	/** In a project's second column; set by the route. */
	readonly column = input(false);

	private readonly _device = computed(() => this._remote.agent(this.deviceId()) ?? this._remote.devices()?.find((item) => item.id === this.deviceId()));
	protected readonly deviceLabel = computed(() => {
		const device = this._device();

		return device ? [device.name, agentLabel(device.agentName, device.model)].filter(Boolean).join(': ') : '';
	});
	/** The device lets the account's other devices answer its approvals. */
	protected readonly canApprove = computed(() => this._device()?.allowRemoteApprovals === true);
	/** Approvals answered here, until the device says what happened. */
	protected readonly answered = signal<ReadonlySet<string>>(new Set());
	/** Another member's computer, where the session is kept too. */
	protected readonly shared = computed(() => !!parseSharedId(this.deviceId()));
	protected readonly max = computed(() => (this.shared() ? MAX_SHARED_PROMPT : MAX_PROMPT));
	protected readonly compact = compactInput;
	protected readonly entries = signal<LogEntry[]>([]);
	/** The start of the first prompt, as the device calls the session. */
	protected readonly title = signal('');
	protected readonly loaded = signal(false);
	protected readonly draft = signal('');
	protected readonly sending = signal(false);
	protected readonly failure = signal('');
	/** Where the last command is: waiting for the device to pick it up. Empty once it runs. */
	protected readonly notice = signal('');
	/** True while the devices load, so the warning does not flash. */
	protected readonly hostOnline = computed(() => {
		const device = this._device();

		// A shared computer is not among the account's devices, and is known a moment later.
		return (!device && (this.shared() ? !this.loaded() : !this._remote.devices())) || (!!device && ('online' in device ? device.online : isOnline(device, this._remote.now())));
	});
	protected readonly transcript = computed(() => transcriptFromLog(this.entries()));
	protected readonly items = computed(() => visibleItems(this.transcript().items));
	protected readonly running = computed(() => turnRunning(this.entries()));

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			this._dropCommands();
		});

		// Another session of the same kind of address keeps this component, so everything follows the address.
		effect((onCleanup) => {
			const deviceId = this.deviceId();
			const sessionId = this.sessionId();

			untracked(() => {
				this._dropCommands();
				this.entries.set([]);
				this.title.set('');
				this.loaded.set(false);
				this.answered.set(new Set());
				this.draft.set('');
				this.sending.set(false);
				this.failure.set('');
				this.notice.set('');
				onCleanup(this._watch(deviceId, sessionId));
				onCleanup(this._watchTitle(deviceId, sessionId));
			});
		});
	}

	protected async send(event: Event) {
		event.preventDefault();

		const text = this.draft().trim();

		if (!text || this.running()) {
			return;
		}

		await this._command({ type: 'message', sessionId: this.sessionId(), text }, () => this.draft.set(''));
	}

	protected stop() {
		void this._command({ type: 'cancel', sessionId: this.sessionId() });
	}

	protected async answer(callId: string, decision: 'approve' | 'deny') {
		this.answered.update((ids) => new Set(ids).add(callId));

		if (!(await this._command({ type: 'approval', sessionId: this.sessionId(), callId, decision }))) {
			this._ask(callId);
		}
	}

	/** Shows the buttons again: the answer did not get through. */
	private _ask(callId: string) {
		this.answered.update((ids) => new Set([...ids].filter((id) => id !== callId)));
	}

	/** Stops following the commands of the session that was open. */
	private _dropCommands() {
		for (const stop of this._commandStops) {
			stop();
		}

		this._commandStops.clear();
	}

	private async _command(
		command: Parameters<ReturnType<RelayRemoteService['store']>['sendCommand']>[1],
		done?: () => void,
	): Promise<boolean> {
		const deviceId = this.deviceId();
		const sessionId = this.sessionId();
		/** Another session may be open by the time the device answers. */
		const here = () => this.deviceId() === deviceId && this.sessionId() === sessionId;

		this.sending.set(true);
		this.failure.set('');

		try {
			const id = await this._remote.store().sendCommand(deviceId, command);

			if (!here()) {
				return true;
			}

			done?.();
			await this._follow(deviceId, id, here, () => command.callId && this._ask(command.callId));

			return true;
		} catch (error) {
			console.error(error);

			if (here()) {
				this.failure.set('Could not send. Try again.');
			}

			return false;
		} finally {
			if (here()) {
				this.sending.set(false);
			}
		}
	}

	/** Watches one command until the host has answered it, so a refusal or an error shows up here. */
	private async _follow(deviceId: string, id: string, here: () => boolean, failed: () => void) {
		this.notice.set('Sent. Waiting for the device.');

		let stop: (() => void) | undefined;
		let finished = false;
		const release = () => {
			finished = true;

			if (stop) {
				stop();
				this._commandStops.delete(stop);
			}
		};

		stop = await this._remote.store().watchCommand(
			deviceId,
			id,
			(command) => {
				if (!here()) {
					return release();
				}

				const outcome = commandOutcome(command);

				this.notice.set(outcome.notice);

				if (outcome.failure) {
					this.failure.set(outcome.failure);
					failed();
				}

				if (outcome.finished) {
					release();
				}
			},
			(error) => {
				console.error(error);

				if (here()) {
					this.notice.set('');
				}
			},
		);

		if (finished || !here()) {
			stop();
		} else {
			this._commandStops.add(stop);
		}
	}

	private _watchTitle(deviceId: string, sessionId: string): () => void {
		let stop: (() => void) | undefined;
		let over = false;

		this._remote
			.store()
			.watchSessions(deviceId, (list) => !over && this.title.set(list.find((item) => item.id === sessionId)?.title ?? ''), console.error, [sessionId])
			.then((unsubscribe) => (over ? unsubscribe() : (stop = unsubscribe)), console.error);

		return () => {
			over = true;
			stop?.();
		};
	}

	/** Shows the log of one session until the returned function is called. */
	private _watch(deviceId: string, sessionId: string): () => void {
		let stop: (() => void) | undefined;
		let over = false;
		const fail = (error: unknown) => {
			console.error(error);

			if (!over) {
				this.failure.set('Could not read this session.');
			}
		};

		this._remote
			.store()
			.watchLog(
				deviceId,
				sessionId,
				(entries) => {
					if (!over) {
						this.entries.set(entries);
						this.loaded.set(true);
					}
				},
				fail,
			)
			.then((unsubscribe) => (over ? unsubscribe() : (stop = unsubscribe)))
			.catch(fail);

		return () => {
			over = true;
			stop?.();
		};
	}
}
