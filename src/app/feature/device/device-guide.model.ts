export type DevicePlace = 'computer' | 'server' | 'terminal';
export type GuideAgentId = 'codex' | 'claude' | 'grok' | 'models';

export interface GuideCommand {
	label: string;
	command: string;
}

export interface GuideAgent {
	id: GuideAgentId;
	label: string;
	/** What the person needs for it. */
	needs: string;
	/** What to press in the desktop app. */
	steps: string[];
}

export const GUIDE_AGENTS: [GuideAgent, ...GuideAgent[]] = [
	{ id: 'codex', label: 'Codex', needs: 'With a ChatGPT subscription.', steps: ['Press Codex under Accounts and sign in with ChatGPT.'] },
	{ id: 'claude', label: 'Claude', needs: 'With a Claude Pro or Max subscription, for your own use.', steps: ['Press Claude under Accounts and sign in.'] },
	{ id: 'grok', label: 'Grok', needs: 'With a SuperGrok or X Premium+ subscription. Grok does not share how much of its limit is used.', steps: ['Press Grok under Accounts and enter the code it shows.'] },
	{
		id: 'models',
		label: 'Our local models',
		needs: 'waw LLM Phi and Qwen are free and run on the device. They need 8 GB of memory and are slow without a graphics card: best for small jobs.',
		steps: ['Install wawCode and Ollama under Agents and models.', 'Press Install next to Phi or Qwen under Local models by Web Art Work.', 'In wawCode, choose the provider Ollama and the model.'],
	},
];

const PHI = 'waw-llm-phi:4-mini';
const QWEN = 'waw-llm-qwen:3.5-4b';

const AGENT_COMMANDS: Record<GuideAgentId, GuideCommand[]> = {
	codex: [{ label: 'Add a Codex account and sign in', command: 'waw-code-device add codex' }],
	claude: [{ label: 'Add a Claude account and sign in', command: 'waw-code-device add claude' }],
	grok: [{ label: 'Add a Grok account and sign in', command: 'waw-code-device add grok' }],
	models: [
		{ label: 'Install Ollama, which runs local models', command: 'waw-code-device ollama' },
		{ label: 'Download Phi', command: `waw-code-device model ${PHI}` },
		{ label: 'Or download Qwen', command: `waw-code-device model ${QWEN}` },
		{ label: 'Add wawCode, the agent that works with them', command: 'waw-code-device add waw-code' },
		{ label: 'Choose the model: Phi here, or the name of Qwen from above', command: `waw-code-device env waw-code WAW_CODE_PROVIDER=ollama WAW_CODE_MODEL=${PHI}` },
	],
};

/** The commands of @wawjs/waw-code-device that make a device with one agent, in order. Its README has the same ones. */
export function deviceCommands(place: DevicePlace, agent: GuideAgentId): GuideCommand[] | null {
	const link = { label: 'Link it to your wawCode account', command: 'waw-code-device link' };

	if (place === 'terminal') {
		return [
			{ label: 'Install the device', command: 'npm install -g @wawjs/waw-code-device' },
			{ label: 'Start it, now and with the computer', command: 'waw-code-device setup' },
			link,
			...AGENT_COMMANDS[agent],
		];
	}

	if (place === 'server') {
		const approvals = { label: 'Let your other devices approve its commands and changes: nobody sits at the server', command: 'waw-code-device remote-approvals on' };

		return [
			{ label: 'Install the device, with Node.js when it is missing', command: 'curl -fsSL https://raw.githubusercontent.com/WebArtWork/waw-code-device/master/install.sh | sudo bash' },
			...[link, ...AGENT_COMMANDS[agent], approvals].map(({ label, command }) => ({ label, command: `sudo ${command}` })),
		];
	}

	return null;
}
