import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID, signal, type Signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { limitSize, readSize, type SizeLimits } from './resizable-size.utils';

export interface ResizableSize extends SizeLimits {
	readonly value: Signal<number>;
	/** Changes the size within its limits, without saving it: a drag saves once, at its end. */
	set(value: number): void;
	save(): void;
	/** Back to the first size; nothing stays saved. */
	reset(): void;
}

/** A size the person can change with <app-resizer>, kept on this device. Call it where inject() works. */
export function resizableSize(name: string, limits: SizeLimits): ResizableSize {
	const key = `${environment.appId}.size.${name}`;
	const storage = <T>(use: (storage: Storage) => T): T | null => {
		try {
			return use(localStorage);
		} catch {
			// Private mode: the size lasts until the page closes.
			return null;
		}
	};
	const saved = isPlatformBrowser(inject(PLATFORM_ID)) ? storage((store) => store.getItem(key)) : null;
	const value = signal(readSize(saved, limits));

	return {
		...limits,
		value: value.asReadonly(),
		set: (next) => value.set(limitSize(next, limits)),
		save: () => void storage((store) => store.setItem(key, String(Math.round(value() * 10) / 10))),
		reset: () => {
			value.set(limits.initial);
			storage((store) => store.removeItem(key));
		},
	};
}
