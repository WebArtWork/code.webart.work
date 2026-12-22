import { computed, inject, Service, signal } from '@angular/core';
import type { AgentClient } from '@wawjs/ai-client';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { isDesktopApp } from '../auth/desktop-google-auth';
import { addAttachments, type Attachment, isLocalAgent, marked, withoutPaths, withPaths } from './attach.model';

/** The desktop app answers this request (electron/attach.ts) with the `desktop-attach` window event. */
const DESKTOP_ATTACH_URL = 'https://desktop-attach.invalid/pick';
const ATTACH_EVENT = 'desktop-attach';
/** The agent tool that came together with attachments: an older agent does not understand them. */
const NEEDED_TOOL = 'image.look';

/** Folders, files and pictures for the next message. Only in the desktop app, with an agent on this computer. */
@Service()
export class AttachService {
	private readonly _agent = inject(AiAgentStore);

	readonly items = signal<Attachment[]>([]);
	/** Of messages that left the field but not the app yet: the chat keeps one waiting while the agent works. */
	private _waiting: Attachment[] = [];
	readonly available = computed(() => isDesktopApp() && isLocalAgent(this._agent.connection()?.url ?? ''));
	readonly supported = computed(() => !!this._agent.info()?.tools.some((tool) => tool.name === NEEDED_TOOL));

	/** Opens the system dialog, or takes the clipboard. */
	async pick(kind: 'folder' | 'file' | 'paste'): Promise<void> {
		const id = crypto.randomUUID();
		const answer = this._answer(id);

		window.open(`${DESKTOP_ATTACH_URL}?${new URLSearchParams({ id, kind })}`);
		this._add(await answer);
	}

	/** Call while files are being dropped: the desktop app sees the drop too and answers by itself. */
	async dropped(): Promise<void> {
		this._add(await this._answer('drop'));
	}

	remove(name: string): void {
		this.items.update((items) => items.filter((item) => item.name !== name));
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

			return client.sendMessage(id, withPaths(text, items), signal);
		};
		const get = async (id: string, signal?: AbortSignal) => withoutPaths(await client.getSession(id, signal));

		return Object.create(client, { sendMessage: { value: send }, getSession: { value: get } }) as AgentClient;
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
