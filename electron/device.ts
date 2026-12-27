import type { BrowserWindow } from 'electron';
import { exec, execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

/**
 * This computer as a wawCode device: the global npm package @wawjs/waw-code-device runs in the background and holds the
 * Codex and Claude accounts. The web app calls `window.open(DESKTOP_DEVICE_URL + '?id=...&action=...')` with `find`,
 * `install` or `start`; the answer comes back as a `desktop-device` window event `{ id, installed, url?, token?, error? }`.
 * Everything else goes from the web app straight to the device's own API on 127.0.0.1.
 */
export const DESKTOP_DEVICE_URL = 'https://desktop-device.invalid/run';

const PACKAGE = '@wawjs/waw-code-device';
const COMMAND = 'waw-code-device';
const NODE_MAJOR = 24;

interface Answer {
	installed: boolean;
	/** The device runs and answers here. */
	url?: string;
	token?: string;
	/** `node`: Node.js is missing or too old; otherwise a line to show. */
	error?: string;
}

/** Only fixed commands get here. On macOS and Linux a program from the menu has a short PATH, so the login shell is asked. */
function _run(command: string, timeout: number): Promise<string> {
	return new Promise((resolve, reject) => {
		const options = { timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024 };
		const done = (error: Error | null, stdout: string, stderr: string) =>
			error ? reject(new Error(`${stderr || stdout || error.message}`.trim().split('\n').slice(-6).join('\n'))) : resolve(stdout.trim());

		if (process.platform === 'win32') {
			exec(command, options, done);
		} else {
			execFile(process.env['SHELL'] ?? '/bin/sh', ['-lc', command], options, done);
		}
	});
}

async function _running(): Promise<Pick<Answer, 'url' | 'token'>> {
	try {
		const home = process.env['WAW_CODE_DEVICE_HOME'] ?? path.join(homedir(), '.waw-code-device');
		const { port, token } = JSON.parse(await readFile(path.join(home, 'control.json'), 'utf8')) as { port: number; token: string };
		const url = `http://127.0.0.1:${port}/device/v1`;
		const response = await fetch(`${url}/state`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });

		await response.body?.cancel();

		return response.ok ? { url, token } : {};
	} catch {
		return {};
	}
}

async function _hasNode(): Promise<boolean> {
	const version = await _run('node --version', 15_000).catch(() => '');

	return Number(/^v(\d+)/.exec(version.split('\n').at(-1) ?? '')?.[1] ?? 0) >= NODE_MAJOR;
}

async function _answer(action: string): Promise<Answer> {
	const running = action === 'install' ? {} : await _running();

	if (running.url) {
		return { installed: true, ...running };
	}

	if (action === 'install') {
		if (!(await _hasNode())) {
			return { installed: false, error: 'node' };
		}

		await _run(`npm install -g --no-audit --no-fund ${PACKAGE}@latest`, 10 * 60_000);
		// A running device of the version before gives way to the new one.
		await _run(`${COMMAND} stop`, 30_000).catch(() => undefined);
	}

	if (action === 'install' || action === 'start') {
		// Starts it now and with the person's session.
		await _run(`${COMMAND} setup`, 90_000);

		return { installed: true, ...(await _running()) };
	}

	return { installed: await _run(`${COMMAND} --version`, 15_000).then(() => true, () => false) };
}

export function answerDevice(window: BrowserWindow, url: string): void {
	const query = new URL(url).searchParams;
	const id = query.get('id') ?? '';

	void _answer(query.get('action') ?? '')
		.catch((error: unknown): Answer => ({ installed: false, error: error instanceof Error ? error.message : String(error) }))
		.then(answer => {
			if (!window.isDestroyed()) {
				return window.webContents.executeJavaScript(
					`window.dispatchEvent(new CustomEvent('desktop-device', { detail: ${JSON.stringify({ id, ...answer }).replace(/\u2028|\u2029/g, ' ')} }))`,
				);
			}

			return undefined;
		})
		.catch(() => undefined);
}
