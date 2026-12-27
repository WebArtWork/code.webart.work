export type DevicePlace = 'computer' | 'server' | 'terminal';

export interface GuideCommand {
	label: string;
	command: string;
}

/** The commands of @wawjs/waw-code-device that make a device, in order. Its README has the same ones. */
export const DEVICE_COMMANDS: Record<DevicePlace, GuideCommand[] | null> = {
	computer: null,
	server: [
		{
			label: 'Install the device, with Node.js when it is missing',
			command: 'curl -fsSL https://raw.githubusercontent.com/WebArtWork/waw-code-device/master/install.sh | sudo bash',
		},
		{ label: 'Link it to your wawCode account', command: 'sudo waw-code-device link' },
		{ label: 'Add a Codex account and sign in', command: 'sudo waw-code-device add codex' },
		{ label: 'Let your other devices approve its commands and changes: nobody sits at the server', command: 'sudo waw-code-device remote-approvals on' },
	],
	terminal: [
		{ label: 'Install the device', command: 'npm install -g @wawjs/waw-code-device' },
		{ label: 'Start it, now and with the computer', command: 'waw-code-device setup' },
		{ label: 'Link it to your wawCode account', command: 'waw-code-device link' },
		{ label: 'Add a Codex account and sign in', command: 'waw-code-device add codex' },
	],
};
