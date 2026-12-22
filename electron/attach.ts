import { app, type BrowserWindow, clipboard, dialog, ipcMain, nativeImage, session } from 'electron';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Attachments of a chat message: the web app calls `window.open(DESKTOP_ATTACH_URL + '?id=...&kind=...')`, the
 * person picks folders or files in the system dialog (or pastes a screenshot), and the paths go back as a
 * `desktop-attach` window event `{ id, items, error? }`. What is dropped on the window comes from
 * electron/attach-preload.ts and goes back with the id `drop`. Files are not copied; a pasted picture has no file yet,
 * so it is saved in the app's data folder.
 */
export const DESKTOP_ATTACH_URL = 'https://desktop-attach.invalid/pick';

interface Item {
	kind: 'folder' | 'file' | 'image';
	path: string;
	name: string;
	/** A small picture as a data URL, for the card. */
	preview?: string;
}

interface Dropped {
	path?: string;
	name?: string;
	bytes?: Uint8Array;
}

const IMAGE = /\.(png|jpe?g|webp|gif|bmp)$/i;

/** Call once, before the window opens: its preload script reports what is dropped on it. */
export function installDrop(): void {
	session.defaultSession.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'attach-preload.js') });
}

/** Call for the window: answers its drops. */
export function answerDrops(window: BrowserWindow): void {
	ipcMain.on('desktop-attach-drop', (event, dropped: Dropped[] | null) => {
		if (window.isDestroyed() || event.senderFrame !== window.webContents.mainFrame) {
			return;
		}

		void (dropped ? Promise.all(dropped.map(async one => _item(one.path ?? (await _save(one.name ?? '', one.bytes ?? new Uint8Array()))))) : Promise.reject(new Error('A dropped file could not be read.')))
			.then(items => _deliver(window, { id: 'drop', items }))
			.catch((error: unknown) => {
				console.error('[attach] Could not attach what was dropped:', error);
				_deliver(window, { id: 'drop', items: [], error: true });
			});
	});
}

export function answerAttach(window: BrowserWindow, url: string): void {
	const query = new URL(url).searchParams;
	const id = query.get('id') ?? '';

	void _items(window, query.get('kind') ?? '', query.get('path') ?? '')
		.then(items => _deliver(window, { id, items }))
		.catch((error: unknown) => {
			console.error('[attach] Could not attach:', error);
			_deliver(window, { id, items: [], error: true });
		});
}

async function _items(window: BrowserWindow, kind: string, file: string): Promise<Item[]> {
	if (kind === 'paste') {
		const pasted = await _pasted();

		return pasted ? [await _item(pasted)] : [];
	}

	// The small picture of an attachment of a saved session; nothing but pictures.
	if (kind === 'preview') {
		return IMAGE.test(file) ? [await _item(file)] : [];
	}

	if (kind !== 'folder' && kind !== 'file') {
		return [];
	}

	const { filePaths } = await dialog.showOpenDialog(window, {
		properties: [kind === 'folder' ? 'openDirectory' : 'openFile', 'multiSelections'],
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

	return _save('screenshot.png', image.toPNG());
}

/** Keeps something that has no file of its own, under a name with the time so nothing is overwritten. */
async function _save(name: string, bytes: Uint8Array): Promise<string> {
	const folder = path.join(app.getPath('userData'), 'attachments');
	const { name: base, ext } = path.parse(path.basename(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'file');
	const time = new Date();
	const two = (value: number) => String(value).padStart(2, '0');
	const stamp = [time.getFullYear(), two(time.getMonth() + 1), two(time.getDate())].join('-');
	const clock = [two(time.getHours()), two(time.getMinutes()), two(time.getSeconds())].join('-');
	const target = path.join(folder, `${base.slice(0, 80)} ${stamp} ${clock}-${String(time.getMilliseconds()).padStart(3, '0')}${ext}`);

	await mkdir(folder, { recursive: true });
	await writeFile(target, bytes);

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
		...(thumbnail && !thumbnail.isEmpty() ? { preview: _small(thumbnail) } : {}),
	};
}

/** Sharp at 240 px on a dense screen, and never larger than the picture is. */
function _small(image: Electron.NativeImage): string {
	const { width, height } = image.getSize();
	const scale = Math.min(1, 480 / height, 960 / width);

	return (scale < 1 ? image.resize({ width: Math.max(1, Math.round(width * scale)), quality: 'best' }) : image).toDataURL();
}

function _deliver(window: BrowserWindow, detail: { id: string; items: Item[]; error?: boolean }): void {
	if (window.isDestroyed()) {
		return;
	}

	void window.webContents
		.executeJavaScript(`window.dispatchEvent(new CustomEvent('desktop-attach', { detail: ${JSON.stringify(detail)} }))`)
		.catch(() => undefined);
}
