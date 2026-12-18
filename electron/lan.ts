import type { BrowserWindow } from 'electron';
import { networkInterfaces } from 'node:os';

/**
 * The address of this computer in the local network (Wi-Fi or cable), so a project running on a port
 * can be opened from a phone on the same network. The web app calls `window.open(DESKTOP_LAN_URL)`;
 * the answer comes back as a `desktop-lan` window event with `{ address }` (an empty string when the
 * computer is on no network).
 */
export const DESKTOP_LAN_URL = 'https://desktop-lan.invalid/address';

/** Network cards of virtual machines and containers: their addresses are not reachable from a phone. */
const VIRTUAL = /vethernet|virtualbox|vmware|vbox|docker|wsl|hyper-v|loopback|bluetooth|tailscale|zerotier|tap-|tun/i;

type Interfaces = ReturnType<typeof networkInterfaces>;

/** The most likely address of this computer on the home or office network, or ''. */
export function lanAddress(interfaces: Interfaces = networkInterfaces()): string {
	const found: { name: string; address: string }[] = [];

	for (const [name, list] of Object.entries(interfaces)) {
		for (const item of list ?? []) {
			if (item.family === 'IPv4' && !item.internal && !VIRTUAL.test(name) && isPrivate(item.address)) {
				found.push({ name, address: item.address });
			}
		}
	}

	// Wi-Fi first, then 192.168.x.x (the usual home network), then the rest.
	const score = (entry: { name: string; address: string }) =>
		(/wi-?fi|wlan|wireless|беспровод|бездрот/i.test(entry.name) ? 4 : 0) +
		(entry.address.startsWith('192.168.') ? 1 : 0) -
		// The default network of VirtualBox host-only adapters: a phone cannot reach it.
		(entry.address.startsWith('192.168.56.') ? 3 : 0);

	return found.sort((a, b) => score(b) - score(a))[0]?.address ?? '';
}

function isPrivate(address: string): boolean {
	const [a, b] = address.split('.').map(Number);

	return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** Answers the web app's request for the address. */
export function deliverLanAddress(window: BrowserWindow): void {
	void window.webContents
		.executeJavaScript(
			`window.dispatchEvent(new CustomEvent('desktop-lan', { detail: ${JSON.stringify({ address: lanAddress() })} }))`,
		)
		.catch(() => undefined);
}
