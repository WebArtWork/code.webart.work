import { Service } from '@angular/core';
import { environment } from '../../../environments/environment';

/** How long the chat may take to show its field. */
const TRIES = 40;
const DELAY_MS = 50;
const KEY = `${environment.appId}.first.`;

/**
 * The first message of a session that was opened to do something. The chat sends it itself, so that its answer and
 * approvals show as for a typed one; when it cannot, the text stays in the field.
 */
@Service()
export class FirstMessageService {
	/** Only what could not be stored: the storage of this device survives a reload, and another tab that sends a text removes it there. */
	private readonly _held = new Map<string, string>();
	private readonly _sending = new Set<string>();

	hold(sessionId: string, text: string): void {
		try {
			localStorage.setItem(KEY + sessionId, text);
			this._held.delete(sessionId);
		} catch {
			// Private mode or a full storage: the text lasts until the page closes.
			this._held.set(sessionId, text);
		}
	}

	private _read(sessionId: string): string {
		try {
			return this._held.get(sessionId) ?? localStorage.getItem(KEY + sessionId) ?? '';
		} catch {
			return '';
		}
	}

	private _drop(sessionId: string): void {
		this._held.delete(sessionId);

		try {
			localStorage.removeItem(KEY + sessionId);
		} catch {
			// Nothing was saved then.
		}
	}

	/**
	 * Sends the held message of this session through the chat in `host`, once. When the chat shows no field, or
	 * `current` says that it shows another session now, the message waits until its session is opened again.
	 */
	async send(sessionId: string, host: HTMLElement, current: () => boolean): Promise<void> {
		const text = this._read(sessionId);

		if (!text || this._sending.has(sessionId)) {
			return;
		}

		this._sending.add(sessionId);
		await this._deliver(text, host, current)
			.then((sent) => sent && this._drop(sessionId))
			.finally(() => this._sending.delete(sessionId));
	}

	/** False when it was not sent. */
	private async _deliver(text: string, host: HTMLElement, current: () => boolean): Promise<boolean> {
		for (let tries = TRIES; tries > 0; tries--) {
			await new Promise((done) => setTimeout(done, DELAY_MS));

			if (!current()) {
				return false;
			}

			const field = host.querySelector<HTMLTextAreaElement>('.composer-input');

			if (field && !field.disabled) {
				const write = (value: string) => {
					field.value = value;
					field.dispatchEvent(new Event('input', { bubbles: true }));
				};

				write(text);
				// The form reads the text on the next render.
				await new Promise((done) => setTimeout(done, DELAY_MS));

				if (!current()) {
					write('');
					return false;
				}

				field.form?.requestSubmit();
				return true;
			}
		}

		return false;
	}
}
