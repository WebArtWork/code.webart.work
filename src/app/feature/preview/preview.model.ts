/** A port number from what the person typed ("4200", " 4200 ", ":4200"), or null when it is not one. */
export function parsePort(text: string): number | null {
	const value = text.trim().replace(/^:/, '');

	if (!/^\d{1,5}$/.test(value)) {
		return null;
	}

	const port = Number(value);

	return port >= 1 && port <= 65535 ? port : null;
}

/** The address of the project under test: this computer on the local network (Wi-Fi), else localhost. */
export function previewUrl(host: string, port: number): string {
	return `http://${host || 'localhost'}:${port}`;
}
