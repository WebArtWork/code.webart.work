import { inject, Pipe, PipeTransform } from '@angular/core';
import { TranslateService } from '@wawjs/ngx-translate';

/**
 * Translates English source text with the same dictionary as the `translate` directive, also during
 * prerender (the directive translates in the browser only), so public pages are prerendered in the
 * default language. Impure on purpose: it reads a signal, so it runs again when the language changes.
 */
@Pipe({ name: 'tr', pure: false })
export class TrPipe implements PipeTransform {
	private readonly _translateService = inject(TranslateService);

	transform(text: string | null | undefined): string {
		return text ? this._translateService.translate(text)() : '';
	}
}
