import { Component, computed, inject, signal } from '@angular/core';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { AuthService } from '../../feature/auth/auth.service';
import { OrganizationsService } from '../../feature/organizations/organizations.service';
import { cleanEmail, NAME_LIMIT, type Organization } from '../../feature/organizations/organizations.utils';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** The Organizations tab of Settings: create, rename and delete them, and say who their members are. */
@Component({
	imports: [ButtonDirective, TrPipe],
	templateUrl: './organizations.component.html',
	styles: `
		.field {
			min-height: 2.75rem;
			min-width: 0;
			flex: 1 1 14rem;
			padding: 0 0.75rem;
			border: 1px solid var(--c-border);
			border-radius: var(--radius);
			background: transparent;
			color: var(--c-text-strong);
		}
	`,
})
export class OrganizationsComponent {
	private readonly _service = inject(OrganizationsService);
	private readonly _auth = inject(AuthService);

	protected readonly nameLimit = NAME_LIMIT;
	protected readonly organizations = this._service.organizations;
	protected readonly error = this._service.error;
	protected readonly uid = computed(() => this._auth.account()?.uid ?? '');
	protected readonly email = computed(() => this._auth.account()?.email ?? '');
	/** The organization being renamed, and the one whose delete waits for a second press. */
	protected readonly renaming = signal('');
	protected readonly deleting = signal('');
	/** The organization the typed email was wrong for. */
	protected readonly badEmail = signal('');

	protected async create(event: Event, input: HTMLInputElement) {
		event.preventDefault();

		if (await this._service.create(input.value)) {
			input.value = '';
		}
	}

	protected async rename(event: Event, item: Organization, name: string) {
		event.preventDefault();

		if (await this._service.rename(item, name)) {
			this.renaming.set('');
		}
	}

	protected async addMember(event: Event, item: Organization, input: HTMLInputElement) {
		event.preventDefault();
		this.badEmail.set(cleanEmail(input.value) ? '' : item.id);

		if (await this._service.addMember(item, input.value)) {
			input.value = '';
		}
	}

	protected removeMember(item: Organization, email: string) {
		void this._service.removeMember(item, email);
	}

	protected remove(item: Organization) {
		this.deleting.set('');
		void this._service.remove(item);
	}
}
