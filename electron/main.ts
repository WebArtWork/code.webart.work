import { createCapacitorElectronApp } from '@capawesome/capacitor-electron';
import { app, dialog } from 'electron';
import { autoUpdater } from 'electron-updater';

import config from './capacitor.electron.config';
import { installDesktopGoogleAuth } from './google-auth';

createCapacitorElectronApp({
	...config,
	hooks: {
		...config.hooks,
		onWindowCreated: async window => {
			installDesktopGoogleAuth(window, app.getName());
			await config.hooks?.onWindowCreated?.(window);
		},
	},
});

// Auto-update from GitHub Releases (see `publish` in electron-builder.config.js).
// Only packaged builds update; `npm run electron:dev` and `electron:run` skip it.
const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

if (app.isPackaged) {
	// A new version downloads by itself and installs when the app quits; the person may restart into it right away.
	autoUpdater.autoDownload = true;
	autoUpdater.autoInstallOnAppQuit = true;

	autoUpdater.on('update-downloaded', info => {
		void dialog
			.showMessageBox({
				type: 'info',
				buttons: ['Перезапустити зараз', 'Пізніше'],
				defaultId: 0,
				cancelId: 1,
				title: 'Оновлення wawCode',
				message: `Нова версія ${info.version} завантажена.`,
				detail: 'Перезапустіть застосунок, щоб оновитися. Або вона встановиться, коли ви його закриєте.',
			})
			.then(({ response }) => {
				if (response === 0) {
					autoUpdater.quitAndInstall();
				}
			});
	});

	void app.whenReady().then(() => {
		const check = () =>
			autoUpdater.checkForUpdates().catch((error: unknown) => {
				console.error('[auto-update] Update check failed:', error);
			});

		void check();
		setInterval(check, UPDATE_CHECK_INTERVAL_MS);
	});
}
