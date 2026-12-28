import { computed, inject, Service, signal } from '@angular/core';
import { AgentApiError, type AgentClient } from '@wawjs/ai-client';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { TranslateService } from '@wawjs/ngx-translate';
import { agentError } from '../../shared/agent-error/agent-error';
import { isDesktopApp } from '../auth/desktop-google-auth';
import { DeviceService } from '../device/device.service';
import { addAttachments, type Attachment, isLocalAgent, marked, readsPaths, type Sent, sentOf, withoutPaths, withPaths } from './attach.model';

/** The desktop app answers this request (electron/attach.ts) with the `desktop-attach` window event. */
const DESKTOP_ATTACH_URL = 'https://desktop-attach.invalid/pick';
const ATTACH_EVENT = 'desktop-attach';
/** The agent tool that came together with attachments: an older agent does not understand them. */
const NEEDED_TOOL = 'image.look';

/** Folders, files and pictures for the next message. Only in the desktop app, with an agent on this computer. */
@Service()
export class AttachService {
	private readonly _agent = inject(AiAgentStore);
	private readonly _device = inject(DeviceService);
	private readonly _translate = inject(TranslateService);

	readonly items = signal<Attachment[]>([]);
	/** Of messages that left the field but not the app yet: the chat keeps one waiting while the agent works. */
	private _waiting: Attachment[] = [];
	/** The messages of the open session. */
	private _sent: Sent[] = [];
	private readonly _previews = new Map<string, Promise<string | undefined>>();
	/** The account of this computer that is connected; undefined for wawCode. */
	private readonly _account = computed(() => this._device.state()?.accounts.find((account) => account.url === this._agent.connection()?.url));
	/** For wawCode and the Claude accounts, which open the paths in a message. Codex and Grok do not get them yet. */
	readonly available = computed(() => isDesktopApp() && isLocalAgent(this._agent.connection()?.url ?? '') && readsPaths(this._account()?.kind));
	readonly supported = computed(() => this._account()?.kind === 'claude' || !!this._agent.info()?.tools.some((tool) => tool.name === NEEDED_TOOL));

	/** Opens the system dialog, or takes the clipboard. */
	async pick(kind: 'folder' | 'file' | 'paste'): Promise<void> {
		this._add(await this._request({ kind }));
	}

	/** Call while files are being dropped: the desktop app sees the drop too and answers by itself. */
	async dropped(): Promise<void> {
		this._add(await this._answer('drop'));
	}

	remove(name: string): void {
		this.items.update((items) => items.filter((item) => item.name !== name));
	}

	/** What was attached to the n-th message with this text; pictures of a saved session are read again. */
	sent(text: string, n: number): Attachment[] | Promise<Attachment[]> {
		const items = this._sent.filter((message) => message.text === text)[n]?.items ?? [];

		if (items.every((item) => item.kind !== 'image' || item.preview)) {
			return items;
		}

		return Promise.all(items.map(async (item) => (item.kind === 'image' ? { ...item, preview: item.preview ?? (await this._preview(item.path)) } : item)));
	}

	/** The attachments go out with the message that is being sent. */
	take(): Attachment[] {
		const items = this.items();

		this._waiting = [...this._waiting, ...items];
		this.items.set([]);

		return items;
	}

	/** The message did not go out after all. */
	giveBack(items: Attachment[]): void {
		this._waiting = this._waiting.filter((item) => !items.includes(item));
		this.items.update((now) => addAttachments(items, now));
	}

	/** The client for the chat: messages go out with their paths, and saved ones come back without them. */
	wrap(client: AgentClient): AgentClient {
		const send = (id: string, text: string, signal?: AbortSignal) => {
			const items = marked(text, this._waiting);

			this._waiting = this._waiting.filter((item) => !items.includes(item));

			this._sent.push({ text: text.trim(), items });

			return this._explained(client.sendMessage(id, withPaths(text, items), signal));
		};
		const get = async (id: string, signal?: AbortSignal) => {
			const session = await client.getSession(id, signal);

			this._sent = sentOf(session);

			return withoutPaths(session);
		};

		return Object.create(client, { sendMessage: { value: send }, getSession: { value: get } }) as AgentClient;
	}

	/** The chat shows an error as it comes, so one about the agent itself is put into the person's language here. */
	private async *_explained<T>(events: AsyncIterable<T>): AsyncGenerator<T> {
		try {
			yield* events;
		} catch (error) {
			throw error instanceof AgentApiError ? new AgentApiError(error.status, error.code, this._translate.translate(agentError(error))()) : error;
		}
	}

	/** Undefined when the picture was moved or deleted since. */
	private _preview(path: string): Promise<string | undefined> {
		let preview = this._previews.get(path);

		if (!preview) {
			preview = this._request({ kind: 'preview', path }).then(
				(items) => items[0]?.preview,
				() => undefined,
			);
			this._previews.set(path, preview);
		}

		return preview;
	}

	private _request(query: Record<string, string>): Promise<Attachment[]> {
		const id = crypto.randomUUID();
		const answer = this._answer(id);

		window.open(`${DESKTOP_ATTACH_URL}?${new URLSearchParams({ id, ...query })}`);

		return answer;
	}

	private _add(added: Attachment[]): void {
		this.items.update((now) => addAttachments(now, added, this._waiting));
	}

	private _answer(id: string): Promise<Attachment[]> {
		return new Promise((resolve, reject) => {
			const onAnswer = (event: Event) => {
				const detail = (event as CustomEvent<{ id: string; items: Attachment[]; error?: boolean }>).detail;

				if (detail?.id !== id) {
					return;
				}

				window.removeEventListener(ATTACH_EVENT, onAnswer);

				if (detail.error) {
					reject(new Error('The desktop app could not attach this.'));
				} else {
					resolve(detail.items);
				}
			};

			window.addEventListener(ATTACH_EVENT, onAnswer);
		});
	}
}
