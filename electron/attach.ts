import { app, type BrowserWindow, clipboard, dialog, nativeImage } from 'electron';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Attachments of a chat message: the web app calls `window.open(DESKTOP_ATTACH_URL + '?id=...&kind=...')`, the
 * person picks folders, files or pictures in the system dialog (or pastes a screenshot), and the paths go back
 * as a `desktop-attach` window event `{ id, items, error? }`. Files are not copied; a pasted picture has no file
 * yet, so it is saved in the app's data folder.
 */
export const DESKTOP_ATTACH_URL = 'https://desktop-attach.invalid/pick';

interface Item {
	kind: 'folder' | 'file' | 'image';
	path: string;
	name: string;
	/** A small picture as a data URL, for the chip. */
	preview?: string;
}

const IMAGE = /\.(png|jpe?g|webp|gif|bmp)$/i;

export function answerAttach(window: BrowserWindow, url: string): void {
	const query = new URL(url).searchParams;
	const id = query.get('id') ?? '';

	void _items(window, query.get('kind') ?? '')
		.then(items => _deliver(window, { id, items }))
		.catch((error: unknown) => {
			console.error('[attach] Could not attach:', error);
			_deliver(window, { id, items: [], error: true });
		});
}

async function _items(window: BrowserWindow, kind: string): Promise<Item[]> {
	if (kind === 'paste') {
		const pasted = await _pasted();

		return pasted ? [await _item(pasted)] : [];
	}

	if (kind !== 'folder' && kind !== 'file' && kind !== 'image') {
		return [];
	}

	const { filePaths } = await dialog.showOpenDialog(window, {
		properties: [kind === 'folder' ? 'openDirectory' : 'openFile', 'multiSelections'],
		...(kind === 'image' ? { filters: [{ name: 'PNG, JPG, WEBP, GIF, BMP', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] } : {}),
	});

	return Promise.all(filePaths.map(_item));
}

/** A file copied in the file manager (Windows), or the picture in the clipboard saved as a PNG. */
async function _pasted(): Promise<string | undefined> {
	if (process.platform === 'win32') {
		const file = clipboard.readBuffer('FileNameW').toString('utf16le').split('\0')[0];

		if (file && (await stat(file).catch(() => undefined))) {
			return file;
		}
	}

	const image = clipboard.readImage();

	if (image.isEmpty()) {
		return undefined;
	}

	const folder = path.join(app.getPath('userData'), 'attachments');
	const time = new Date();
	const two = (value: number) => String(value).padStart(2, '0');
	const stamp = [time.getFullYear(), two(time.getMonth() + 1), two(time.getDate())].join('-');
	const clock = [two(time.getHours()), two(time.getMinutes()), two(time.getSeconds())].join('-');
	const target = path.join(folder, `screenshot ${stamp} ${clock}-${String(time.getMilliseconds()).padStart(3, '0')}.png`);

	await mkdir(folder, { recursive: true });
	await writeFile(target, image.toPNG());

	return target;
}

async function _item(file: string): Promise<Item> {
	const kind = (await stat(file)).isDirectory() ? 'folder' : IMAGE.test(file) ? 'image' : 'file';
	const thumbnail = kind === 'image' ? nativeImage.createFromPath(file) : undefined;

	return {
		kind,
		// Forward slashes work everywhere and a model does not trip over them.
		path: process.platform === 'win32' ? file.replace(/\\/g, '/') : file,
		name: path.basename(file) || file,
		...(thumbnail && !thumbnail.isEmpty() ? { preview: thumbnail.resize({ height: 80 }).toDataURL() } : {}),
	};
}

function _deliver(window: BrowserWindow, detail: { id: string; items: Item[]; error?: boolean }): void {
	if (window.isDestroyed()) {
		return;
	}

	void window.webContents
		.executeJavaScript(`window.dispatchEvent(new CustomEvent('desktop-attach', { detail: ${JSON.stringify(detail)} }))`)
		.catch(() => undefined);
}
