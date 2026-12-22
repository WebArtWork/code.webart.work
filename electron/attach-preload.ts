import { ipcRenderer, webUtils } from 'electron';

/**
 * Files and folders dropped on the window. Only a preload script may learn the full path of a dropped file, and
 * only the main process may use it, so nothing here is given to the page: the paths go to electron/attach.ts, which
 * answers the page like the system dialog does. A picture dragged out of a browser or a messenger can have no file
 * behind it: then its bytes are sent and saved.
 */
const MAX_BYTES = 50 * 1024 * 1024;

window.addEventListener(
	'drop',
	event => {
		const files = event.isTrusted ? [...(event.dataTransfer?.files ?? [])] : [];

		if (!files.length) {
			return;
		}

		void Promise.all(
			files.map(async file => {
				const path = webUtils.getPathForFile(file);

				if (path) {
					return { path };
				}

				if (file.size > MAX_BYTES) {
					throw new Error('too large');
				}

				return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
			}),
		)
			.catch(() => null)
			.then(dropped => ipcRenderer.send('desktop-attach-drop', dropped));
	},
	true,
);
