import { Component, ElementRef, inject, input, signal } from '@angular/core';
import type { ResizableSize } from './resizable-size';

/**
 * The line between two columns: drag it, or focus it and use the arrow keys; a double click brings the first size
 * back. It measures from the left edge of its parent element. Give it an aria-label.
 */
@Component({
	selector: 'app-resizer',
	template: '',
	host: {
		role: 'separator',
		tabindex: '0',
		'aria-orientation': 'vertical',
		'[attr.aria-valuenow]': 'round(size().value())',
		'[attr.aria-valuemin]': 'size().min',
		'[attr.aria-valuemax]': 'size().max',
		'[class.dragging]': 'dragging()',
		'(pointerdown)': 'start($event)',
		'(pointermove)': 'move($event)',
		'(lostpointercapture)': 'end()',
		'(dblclick)': 'size().reset()',
		'(keydown)': 'onKey($event)',
	},
	styles: `
		:host {
			position: relative;
			z-index: 10;
			flex-shrink: 0;
			width: 9px;
			margin-inline: -4px;
			cursor: col-resize;
			touch-action: none;
			user-select: none;
			outline: none;
		}
		:host::after {
			content: '';
			position: absolute;
			inset-block: 0;
			left: 4px;
			width: 1px;
			background: var(--c-border);
		}
		:host(:hover)::after,
		:host(:focus-visible)::after,
		:host(.dragging)::after {
			left: 3px;
			width: 3px;
			background: var(--c-accent);
		}
	`,
})
export class ResizerComponent {
	readonly size = input.required<ResizableSize>();
	/** What the size is counted in: pixels, or percent of the parent's width. */
	readonly unit = input<'px' | '%'>('px');

	protected readonly dragging = signal(false);
	protected readonly round = Math.round;
	private readonly _element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
	private _moved = false;

	protected start(event: PointerEvent): void {
		if (event.button === 0) {
			this._element.setPointerCapture(event.pointerId);
			this._moved = false;
			this.dragging.set(true);
		}
	}

	protected move(event: PointerEvent): void {
		const parent = this._element.parentElement;

		if (!this.dragging() || !parent) {
			return;
		}

		const { left, width } = parent.getBoundingClientRect();
		const position = event.clientX - left;

		this._moved = true;
		this.size().set(this.unit() === '%' ? (position / width) * 100 : position);
	}

	protected end(): void {
		this.dragging.set(false);

		// A click alone changes nothing, so it saves nothing.
		if (this._moved) {
			this.size().save();
		}
	}

	protected onKey(event: KeyboardEvent): void {
		const step = this.unit() === '%' ? 2 : 16;
		const size = this.size();
		const next = { ArrowLeft: size.value() - step, ArrowRight: size.value() + step, Home: size.min, End: size.max }[event.key];

		if (next !== undefined) {
			event.preventDefault();
			size.set(next);
			size.save();
		}
	}
}
