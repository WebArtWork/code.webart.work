import { isPlatformBrowser } from '@angular/common';
import { computed, inject, PLATFORM_ID, Service, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { isDesktopApp } from '../auth/desktop-google-auth';
import { parsePort, previewUrl } from './preview.model';

/** The desktop app answers this request (electron/lan.ts) with the `desktop-lan` window event. */
const DESKTOP_LAN_URL = 'https://desktop-lan.invalid/address';
const LAN_EVENT = 'desktop-lan';
const LAN_TIMEOUT_MS = 2000;

/**
 * The project under test, opened from a phone or another computer: the person types only a port, and the
 * address is built from this computer's address on the local network (Wi-Fi). Kept on this device only,
 * never synced or committed.
 */
@Service()
export class PreviewService {
	private readonly _isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
	private readonly _key = `${environment.appId}.previewPort`;

	readonly port = signal<number | null>(null);
	/** This computer on the local network; '' when it is not known (a browser, or no network). */
	readonly host = signal('');
	readonly url = computed(() => {
		const port = this.port();

		return port ? previewUrl(this.host(), port) : '';
	});

	constructor() {
		if (!this._isBrowser) {
			return;
		}

		try {
			this.port.set(parsePort(localStorage.getItem(this._key) ?? ''));
		} catch {
			// Nothing saved, or private mode.
		}

		void this.refreshHost();
	}

	/** Saves the port the person typed; false when it is not a port. An empty text clears it. */
	setPort(text: string): boolean {
		if (!text.trim()) {
			this.port.set(null);
			this._write(null);

			return true;
		}

		const port = parsePort(text);

		if (!port) {
			return false;
		}

		this.port.set(port);
		this._write(port);

		return true;
	}

	/** Asks the desktop app for this computer's address on the network (the network can change). */
	refreshHost(): Promise<void> {
		if (!this._isBrowser || !isDesktopApp()) {
			return Promise.resolve();
		}

		return new Promise((resolve) => {
			const done = (address: string) => {
				window.removeEventListener(LAN_EVENT, onAnswer);
				clearTimeout(timer);
				this.host.set(address);
				resolve();
			};
			const onAnswer = (event: Event) => done((event as CustomEvent<{ address?: string }>).detail?.address ?? '');
			const timer = setTimeout(() => done(''), LAN_TIMEOUT_MS);

			window.addEventListener(LAN_EVENT, onAnswer);
			window.open(DESKTOP_LAN_URL);
		});
	}

	private _write(port: number | null): void {
		try {
			if (port) {
				localStorage.setItem(this._key, String(port));
			} else {
				localStorage.removeItem(this._key);
			}
		} catch {
			// Private mode: the port lasts until the page closes.
		}
	}
}
