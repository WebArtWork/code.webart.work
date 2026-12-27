export interface SizeLimits {
	initial: number;
	min: number;
	max: number;
}

export function limitSize(value: number, { min, max }: SizeLimits): number {
	return Math.min(Math.max(value, min), max);
}

/** The saved size, or the first one when nothing usable is saved. */
export function readSize(saved: string | null, limits: SizeLimits): number {
	const value = Number(saved);

	return saved?.trim() && Number.isFinite(value) ? limitSize(value, limits) : limits.initial;
}
