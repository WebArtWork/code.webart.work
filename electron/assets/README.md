# Build resources

App icons for packaging with electron-builder:

- `icon.png`: the wawCode icon at 1024 x 1024; electron-builder converts it for macOS, Windows and Linux.
- `icon.icns` (macOS) and `icon.ico` (Windows) are optional; they win over `icon.png`.
- `splash.html`: the screen shown while the desktop app starts.

See https://www.electron.build/configuration/icons for details.
