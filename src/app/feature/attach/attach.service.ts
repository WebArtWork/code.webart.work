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
	readonly available = computed(() => isDesktopApp() && isLocalAgent(this._agent.connection()?.url ?? ''));
	readonly supported = computed(() => !!this._agent.info()?.tools.some((tool) => tool.name === NEEDED_TOOL));

	/** Opens the system dialog (or takes the clipboard) and returns what was added. */
	async pick(kind: Attachment['kind'] | 'paste'): Promise<Attachment[]> {
		const before = this.items();
		const all = addAttachments(before, await this._ask(kind));

		this.items.set(all);

		return all.slice(before.length);
	}

	remove(name: string): void {
		this.items.update((items) => items.filter((item) => item.name !== name));
	}

	/** The client for the chat: messages go out with their paths, and saved ones come back without them. */
	wrap(client: AgentClient): AgentClient {
		const send = (id: string, text: string, signal?: AbortSignal) => {
			const items = marked(text, this.items());

			this.items.update((all) => all.filter((item) => !items.includes(item)));

			return client.sendMessage(id, withPaths(text, items), signal);
		};
		const get = async (id: string, signal?: AbortSignal) => withoutPaths(await client.getSession(id, signal));

		return Object.create(client, { sendMessage: { value: send }, getSession: { value: get } }) as AgentClient;
	}

	private _ask(kind: string): Promise<Attachment[]> {
		const id = crypto.randomUUID();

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
			window.open(`${DESKTOP_ATTACH_URL}?${new URLSearchParams({ id, kind })}`);
		});
	}
}
