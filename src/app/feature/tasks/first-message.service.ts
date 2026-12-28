import { Service } from '@angular/core';

/** How long the chat may take to show its field. */
const TRIES = 40;
const DELAY_MS = 50;

/**
 * The first message of a session that was opened to do something. The chat sends it itself, so that its answer and
 * approvals show as for a typed one; when it cannot, the text stays in the field.
 */
@Service()
export class FirstMessageService {
	private readonly _held = new Map<string, string>();

	hold(sessionId: string, text: string): void {
		this._held.set(sessionId, text);
	}

	/** Sends the held message of this session through the chat in `host`, once. */
	async send(sessionId: string, host: HTMLElement): Promise<void> {
		const text = this._held.get(sessionId);

		if (!text) {
			return;
		}

		this._held.delete(sessionId);

		for (let tries = TRIES; tries > 0; tries--) {
			await new Promise((done) => setTimeout(done, DELAY_MS));

			const field = host.querySelector<HTMLTextAreaElement>('.composer-input');

			if (field && !field.disabled) {
				field.value = text;
				field.dispatchEvent(new Event('input', { bubbles: true }));
				// The form reads the text on the next render.
				setTimeout(() => field.form?.requestSubmit(), DELAY_MS);
				return;
			}
		}
	}
}
