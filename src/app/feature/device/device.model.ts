/** The state of @wawjs/waw-code-device, from its API on this computer (`GET /device/v1/state`). */
export type AccountKind = 'codex' | 'claude' | 'grok';

export const KIND_LABELS: Record<AccountKind, string> = { codex: 'Codex', claude: 'Claude', grok: 'Grok' };

/** What the device can add. The first version did not say it, and one newer than this app may know more. */
export function accountKinds(state: Pick<DeviceState, 'accountKinds'>): AccountKind[] {
	return (state.accountKinds ?? ['codex', 'claude']).filter((kind) => Object.hasOwn(KIND_LABELS, kind));
}

export type AccountState = 'installing' | 'starting' | 'signed_out' | 'ready' | 'sign_in_again' | 'error';

export interface UsageWindow {
	id: string;
	usedPercent: number;
	/** ms since epoch. */
	resetsAt?: number;
	resetsText?: string;
}

export interface Usage {
	windows: UsageWindow[];
	limited: boolean;
	updatedAt: number;
}

export interface DeviceAccount {
	id: string;
	kind: AccountKind;
	name: string;
	/** What the agent is called, such as "Codex: Work". */
	title: string;
	url: string;
	token: string;
	state: AccountState;
	email?: string;
	plan?: string;
	error?: string;
	usage?: Usage;
	login?: { url: string; code?: string; needsCode?: boolean };
	loginError?: string;
	previousEmail?: string;
}

export interface DeviceModel {
	name: string;
	title: string;
	downloadGb: number;
	installed: boolean;
	fits: boolean;
	note: string;
	/** What there is too little of when it does not fit; missing before device 0.5.0, which has only `note`. */
	missing?: { what: 'memory' | 'disk'; neededGb: number };
	/** Where it runs well; missing when it does not, and before device 0.5.0. */
	runsOn?: 'card' | 'processor';
	progress?: { status: string; percent: number };
	error?: string;
}

export interface DeviceApproval {
	callId: string;
	tool: string;
	summary: string;
}

export interface DeviceState {
	version: string;
	/** This computer in the account, the same for all its agents. */
	id?: string;
	name: string;
	allowRemoteApprovals: boolean;
	linked?: { email: string };
	linkError?: string;
	relayError?: string;
	/** Missing in the first version, 0.1.0. */
	accountKinds?: AccountKind[];
	accounts: DeviceAccount[];
	agents: { name: string; title: string; url: string; token: string; running: boolean }[];
	models: {
		running: boolean;
		models: DeviceModel[];
		/** The name of the model that suits the computer best; missing when none does. This and `computer` are new in 0.5.0. */
		suggested?: string;
		computer?: { memoryGb: number; cores: number; card?: { name: string; memoryGb: number } };
	};
	approvals: DeviceApproval[];
}

export const STATE_LABELS: Record<AccountState, string> = {
	installing: 'Installing',
	starting: 'Starting',
	signed_out: 'Not signed in',
	ready: 'Ready',
	sign_in_again: 'Sign in again',
	error: 'Does not work',
};

/** The words for a limit; another one keeps the provider's name. */
export function windowLabel(id: string): string {
	return id === 'five_hour' ? '5 hours' : id === 'weekly' ? 'Week' : id.replace(/_/g, ' ');
}

/** When a limit resets, in the person's language; the provider's words when it gives no exact time. */
export function resetLabel(window: UsageWindow, language: string, now = new Date()): string {
	if (!window.resetsAt) {
		return window.resetsText ?? '';
	}

	const at = new Date(window.resetsAt);
	const sameDay = at.toDateString() === now.toDateString();

	return new Intl.DateTimeFormat(language === 'ua' ? 'uk' : language, {
		...(sameDay ? {} : { day: 'numeric', month: 'short' }),
		hour: '2-digit',
		minute: '2-digit',
	}).format(at);
}

/** Usage another device sent as text; null for anything else. */
export function parseUsage(value: unknown): Usage | null {
	if (typeof value !== 'string') {
		return null;
	}

	try {
		const usage = JSON.parse(value) as Partial<Usage>;
		const windows = (Array.isArray(usage.windows) ? usage.windows : [])
			.filter((item) => item && typeof item.id === 'string' && Number.isFinite(item.usedPercent))
			.map((item) => ({
				id: item.id.slice(0, 40),
				usedPercent: Math.min(100, Math.max(0, item.usedPercent)),
				...(Number.isFinite(item.resetsAt) ? { resetsAt: item.resetsAt } : {}),
				...(typeof item.resetsText === 'string' ? { resetsText: item.resetsText.slice(0, 80) } : {}),
			}));

		return windows.length ? { windows, limited: usage.limited === true, updatedAt: Number(usage.updatedAt) || 0 } : null;
	} catch {
		return null;
	}
}

/** What to expect of a model on its computer, in words of the app. */
export function modelNote(model: DeviceModel, models: DeviceState['models']): string {
	if (model.error) return model.error;
	if (model.missing) return model.missing.what === 'memory' ? 'Not enough memory. Needed at least, in GB:' : 'Not enough free disk space. Needed, in GB:';
	if (!model.fits) return model.note;
	if (model.runsOn === 'card') return 'Runs on the graphics card, fast';
	// Older devices do not say where a model runs.
	if (model.runsOn || !models.computer) return 'Fits this computer. Slow without a graphics card: best for small jobs.';
	return 'This computer is too weak for it: very slow.';
}
