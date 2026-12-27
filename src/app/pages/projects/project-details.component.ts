import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { map } from 'rxjs';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { PROJECT_NAME_MAX, projectPin, type AccountProject } from '../../feature/projects/account-projects.utils';
import { DevicesSectionComponent } from '../../feature/relay/devices-section.component';
import { SessionPrefsService } from '../../feature/shell/session-prefs.service';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** A project in the second column of Projects: pin, rename, delete and the way to its page. */
@Component({
	imports: [ButtonDirective, DevicesSectionComponent, RouterLink, TrPipe],
	host: { class: 'block min-h-0 flex-1 overflow-y-auto' },
	template: `
		<div class="px-4 py-6">
			@if (error()) {
				<p class="app-alert mb-4" role="alert">{{ error() | tr }}</p>
			}

			@if (project(); as item) {
				@if (renaming()) {
					<form class="flex flex-wrap gap-2" (submit)="rename($event, item, name.value)">
						<input #name class="theme-focus min-h-11 min-w-0 flex-[1_1_14rem] rounded-[var(--radius)] border border-[var(--c-border)] bg-transparent px-3 text-[var(--c-text-strong)]" type="text" [value]="item.name" [maxLength]="limit" [attr.aria-label]="'Project name' | tr" />
						<button wbutton>{{ 'Save' | tr }}</button>
						<button wbutton type="secondary" [text]="true" [disableSubmit]="true" (wClick)="renaming.set(false)">{{ 'Cancel' | tr }}</button>
					</form>
				} @else {
					<div class="flex flex-wrap items-center gap-2">
						<h2 class="min-w-0 flex-1 break-words text-2xl font-semibold text-[var(--c-text-strong)]">{{ item.name }}</h2>
						<button
							class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full"
							[class.text-[var(--c-accent)]]="prefs.pinned().has(projectPin(item.id))"
							[attr.aria-label]="(prefs.pinned().has(projectPin(item.id)) ? 'Unpin' : 'Pin') | tr"
							(click)="prefs.togglePinned(projectPin(item.id))"
							type="button"
						>
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true">push_pin</span>
						</button>
						<button wbutton type="secondary" [text]="true" [isMultipleClicksAllowed]="true" (wClick)="renaming.set(true)">{{ 'Rename' | tr }}</button>
						@if (projects.canDelete(item)) {
							@if (deleting()) {
								<button wbutton type="danger" [outlined]="true" (wClick)="remove(item)">{{ 'Delete for good' | tr }}</button>
								<button wbutton type="secondary" [text]="true" (wClick)="deleting.set(false)">{{ 'Cancel' | tr }}</button>
							} @else {
								<button wbutton type="secondary" [text]="true" [isMultipleClicksAllowed]="true" (wClick)="deleting.set(true)">{{ 'Delete' | tr }}</button>
							}
						}
					</div>
				}
				<a class="mt-4" wbutton icon="arrow_forward" iconPos="right" [routerLink]="['/project', item.id]">{{ 'Open project' | tr }}</a>
				@if (!item.orgId) {
					<app-devices-section class="mt-8" [next]="'/projects/project/' + item.id" />
				}
			} @else {
				<p class="text-sm">{{ 'Loading…' | tr }}</p>
			}
		</div>
	`,
})
export class ProjectDetailsComponent {
	private readonly _router = inject(Router);
	private readonly _route = inject(ActivatedRoute);

	protected readonly projects = inject(AccountProjectsService);
	protected readonly prefs = inject(SessionPrefsService);
	protected readonly projectPin = projectPin;
	protected readonly limit = PROJECT_NAME_MAX;
	protected readonly id = toSignal(this._route.paramMap.pipe(map((params) => params.get('projectId') ?? '')), {
		initialValue: this._route.snapshot.paramMap.get('projectId') ?? '',
	});
	protected readonly project = computed(() => this.projects.projects()?.find((item) => item.id === this.id()));
	protected readonly renaming = signal(false);
	protected readonly deleting = signal(false);
	protected readonly error = signal('');

	constructor() {
		// Another project opened: nothing typed or half confirmed carries over.
		effect(() => {
			this.id();
			untracked(() => {
				this.renaming.set(false);
				this.deleting.set(false);
				this.error.set('');
			});
		});

		effect(() => {
			if (this.projects.projects() && !this.project() && !this.projects.error()) {
				untracked(() => void this._router.navigate(['/projects'], { replaceUrl: true }));
			}
		});
	}

	protected async rename(event: Event, item: AccountProject, name: string) {
		event.preventDefault();
		this.renaming.set(false);
		this.error.set('');

		try {
			await this.projects.rename(item, name);
		} catch (error) {
			console.error(error);
			this.error.set('Could not save the project. Try again.');
		}
	}

	protected async remove(item: AccountProject) {
		this.deleting.set(false);
		this.error.set('');

		try {
			await this.projects.remove(item);
		} catch (error) {
			console.error(error);
			this.error.set('Could not delete the project. Try again.');
		}
	}
}
