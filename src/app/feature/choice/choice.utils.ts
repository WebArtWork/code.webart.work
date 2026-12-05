import type { ModelList } from '@wawjs/ai-client';

/** The chosen model per agent address. */
export type ModelChoices = Record<string, string>;

/** Reads the saved choices, keeping only string values. */
export function readChoices(key: string): ModelChoices {
	try {
		const raw = JSON.parse(globalThis.localStorage?.getItem(key) ?? '{}') as unknown;
		if (!raw || typeof raw !== 'object') {
			return {};
		}
		return Object.fromEntries(
			Object.entries(raw).filter(
				(entry): entry is [string, string] => typeof entry[1] === 'string',
			),
		);
	} catch {
		return {};
	}
}

/**
 * The model to run new sessions on: the saved choice while the agent still offers it, else '' (the
 * agent's default). While the list loads, the saved choice holds.
 */
export function pickModel(saved: string | undefined, list: ModelList | null): string {
	if (!saved) {
		return '';
	}
	if (!list) {
		return saved;
	}
	return list.models.some((model) => model.id === saved) ? saved : '';
}

/** "4.7 GB" for a download size. */
export function formatSize(bytes: number): string {
	if (!bytes) {
		return '';
	}
	const gb = bytes / 1024 ** 3;
	return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
}
