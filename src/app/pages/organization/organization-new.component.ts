import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { OrganizationsService } from '../../feature/organizations/organizations.service';
import { NAME_LIMIT } from '../../feature/organizations/organizations.utils';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** The new organization form, in the second column of Projects. */
@Component({
	imports: [ButtonDirective, TrPipe],
	host: { class: 'block min-h-0 flex-1 overflow-y-auto' },
	template: `
		<form class="grid max-w-xl gap-3 px-4 py-6" (submit)="create($event, name.value)">
			<h2 class="text-2xl font-semibold text-[var(--c-text-strong)]">{{ 'New organization' | tr }}</h2>
			<input #name class="theme-focus min-h-11 rounded-[var(--radius)] border border-[var(--c-border)] bg-transparent px-3 text-[var(--c-text-strong)]" type="text" autocomplete="off" [maxLength]="limit" [attr.aria-label]="'Organization name' | tr" [placeholder]="'Organization name' | tr" />
			@if (error(); as message) {
				<p class="app-alert" role="alert">{{ message | tr }}</p>
			}
			<div>
				<button wbutton [loading]="saving()">{{ 'Create organization' | tr }}</button>
			</div>
		</form>
	`,
})
export class OrganizationNewComponent {
	private readonly _router = inject(Router);
	private readonly _service = inject(OrganizationsService);
	protected readonly error = this._service.error;
	protected readonly limit = NAME_LIMIT;
	protected readonly saving = signal(false);

	protected async create(event: Event, name: string) {
		event.preventDefault();

		if (this.saving()) {
			return;
		}

		this.saving.set(true);
		const id = await this._service.create(name);
		this.saving.set(false);

		if (id) {
			await this._router.navigate(['/projects/org', id], { replaceUrl: true });
		}
	}
}
