import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { map } from 'rxjs';
import { AuthService } from '../../feature/auth/auth.service';
import { DeviceGuideComponent } from '../../feature/device/device-guide.component';
import { OrganizationsService } from '../../feature/organizations/organizations.service';
import { cleanEmail, NAME_LIMIT, type OrganizationDevice } from '../../feature/organizations/organizations.utils';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { hasDevicePackage, isOnline } from '../../feature/relay/relay.model';
import { RelayRemoteService } from '../../feature/relay/relay.remote.service';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** An organization, in the second column of Projects: its projects, members and devices. */
@Component({
	imports: [ButtonDirective, DeviceGuideComponent, RouterLink, TrPipe],
	host: { class: 'block min-h-0 flex-1 overflow-y-auto' },
	templateUrl: './organization.component.html',
})
export class OrganizationComponent {
	private readonly _service = inject(OrganizationsService);
	private readonly _auth = inject(AuthService);
	private readonly _router = inject(Router);
	private readonly _route = inject(ActivatedRoute);
	private readonly _remote = inject(RelayRemoteService);
	private readonly _projects = inject(AccountProjectsService);

	protected readonly nameLimit = NAME_LIMIT;
	protected readonly error = this._service.error;
	protected readonly id = toSignal(this._route.paramMap.pipe(map((params) => params.get('orgId') ?? '')), {
		initialValue: this._route.snapshot.paramMap.get('orgId') ?? '',
	});
	protected readonly organization = computed(() => this._service.organizations()?.find((item) => item.id === this.id()));
	protected readonly uid = computed(() => this._auth.account()?.uid ?? '');
	protected readonly email = computed(() => this._auth.account()?.email ?? '');
	protected readonly owner = computed(() => this.organization()?.ownerUid === this.uid());
	protected readonly projects = computed(() => (this._projects.projects() ?? []).filter((item) => item.orgId === this.id()));
	/** The devices listed in the organization; null while loading. */
	protected readonly devices = signal<OrganizationDevice[] | null>(null);
	/** The account's own devices whose models are not shared here yet. Only waw-code-device can share. */
	protected readonly others = computed(() => {
		const listed = new Set((this.devices() ?? []).filter((item) => item.shareModels).map((item) => item.id));

		return this._remote
			.machines()
			.filter((machine) => machine.agents.some((agent) => hasDevicePackage(agent.machineId)) && !listed.has(`${this.uid()}_${machine.id}`))
			.map((machine) => ({ id: machine.id, name: machine.name }));
	});
	/** The account's own devices are still loading. */
	protected readonly waiting = computed(() => !this._remote.error() && this._remote.devices() === null);
	/** Nothing is listed and the account has no device to list, so the guide shows by itself. */
	protected readonly firstDevice = computed(() => !this.waiting() && this.devices()?.length === 0 && !this.others().length);
	/** The guide opened again by hand, when there are devices already. */
	protected readonly guideOpen = signal(false);
	/** Where the devices page goes back to. */
	protected readonly here = computed(() => `/projects/org/${this.id()}`);
	protected readonly renaming = signal(false);
	protected readonly deleting = signal(false);
	protected readonly badEmail = signal(false);

	constructor() {
		// Deleted, left, or not a member.
		effect(() => {
			if (this._service.organizations() && !this.organization() && !this.error()) {
				untracked(() => void this._router.navigate(['/projects'], { replaceUrl: true }));
			}
		});

		effect((onCleanup) => {
			const id = this.id();
			let left = false;
			let stop: (() => void) | undefined;

			onCleanup(() => {
				left = true;
				stop?.();
			});

			untracked(() => {
				this.devices.set(null);
				this.guideOpen.set(false);
				this.renaming.set(false);
				this.deleting.set(false);
				this.badEmail.set(false);
				void this._service
					.watchDevices(id, (list) => !left && this.devices.set(list))
					.then((done) => (left ? done() : (stop = done)), console.error);
			});
		});
	}

	protected async rename(event: Event, name: string) {
		event.preventDefault();
		const item = this.organization();

		if (item && (await this._service.rename(item, name))) {
			this.renaming.set(false);
		}
	}

	protected async addMember(event: Event, input: HTMLInputElement) {
		event.preventDefault();
		const item = this.organization();

		this.badEmail.set(!cleanEmail(input.value));

		if (item && (await this._service.addMember(item, input.value))) {
			input.value = '';
		}
	}

	protected removeMember(email: string) {
		const item = this.organization();

		if (item) {
			void this._service.removeMember(item, email);
		}
	}

	protected remove() {
		const item = this.organization();

		if (item) {
			void this._service.remove(item);
		}
	}

	/** What the members can use on a listed computer now, in words. */
	protected state(device: OrganizationDevice): string {
		if (!device.shareModels) {
			return 'Nothing is shared from it';
		}

		if (!device.agents.length) {
			return 'Offline, or no local model is ready on it';
		}

		return isOnline(device, this._remote.now()) ? '' : 'Offline';
	}

	protected share(machine: { id: string; name: string }) {
		const item = this.organization();

		if (item) {
			void this._service.shareDevice(item, machine);
		}
	}

	protected unshare(id: string) {
		const item = this.organization();

		if (item) {
			void this._service.unshareDevice(item, id);
		}
	}
}
