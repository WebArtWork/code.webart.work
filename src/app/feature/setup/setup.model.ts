import type { HostAgent, OllamaState, RecommendedModel } from '@wawjs/ai-host';

/** The agent the desktop app sets up by itself, as the host catalog names it. */
export const SETUP_AGENT = 'waw-code';
/** The agent's provider and model variables (`<PREFIX>_PROVIDER`, `<PREFIX>_MODEL`). */
export const SETUP_ENV_PREFIX = 'WAW_CODE';

export interface SetupPlan {
	/** wawCode is not installed on this computer yet. */
	installAgent: boolean;
	/** Ollama is not installed (it is installed from the official source, then started). */
	installOllama: boolean;
	/** Ollama is installed but not running. */
	startOllama: boolean;
	/** The model that fits this computer best; null when the computer fits none. */
	model: RecommendedModel | null;
	/** The model still has to be downloaded. */
	downloadModel: boolean;
	/** Bytes to download: the model, when it is not on this computer yet. */
	downloadBytes: number;
	/** There is nothing to set up. */
	ready: boolean;
}

/**
 * What the first run has to do so that wawCode works with Ollama and a model on this computer.
 * `ollama` is null while it is still being read.
 */
export function planSetup(agents: readonly Pick<HostAgent, 'name'>[], ollama: OllamaState | null): SetupPlan {
	const installAgent = !agents.some((agent) => agent.name === SETUP_AGENT);
	const installOllama = ollama ? !ollama.installed : true;
	const startOllama = !!ollama && ollama.installed && !ollama.running;
	// Prefer a recommended model that is already downloaded, else the best one that fits.
	const recommended = ollama?.recommended ?? [];
	const model = recommended.find((item) => item.downloaded) ?? recommended[0] ?? null;
	const downloadModel = !!model && !model.downloaded;
	const downloadBytes = downloadModel ? model.sizeBytes : 0;

	return {
		installAgent,
		installOllama,
		startOllama,
		model,
		downloadModel,
		downloadBytes,
		ready: !installAgent && !installOllama && !startOllama && !downloadModel && !!model,
	};
}

/** The settings that make wawCode use Ollama on this computer, never a server. */
export function setupEnv(model: RecommendedModel | null): { set: Record<string, string>; unset: string[] } {
	const set: Record<string, string> = { [`${SETUP_ENV_PREFIX}_PROVIDER`]: 'ollama' };

	if (model) {
		set[`${SETUP_ENV_PREFIX}_MODEL`] = model.name;
	}

	// An Ollama on another computer would send the work off this one.
	return { set, unset: ['OLLAMA_HOST', ...(model ? [] : [`${SETUP_ENV_PREFIX}_MODEL`])] };
}
