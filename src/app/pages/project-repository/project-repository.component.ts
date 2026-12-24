import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** Where a repository is added to a project. Its content is the next step. */
@Component({
	imports: [RouterLink, TrPipe],
	template: `
		<div class="app-page max-w-3xl">
			<div class="flex items-center gap-2">
				<a class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-full" [routerLink]="['/profile', id]" [attr.aria-label]="'Back' | tr">
					<span class="material-symbols-outlined text-[20px]" aria-hidden="true">arrow_back</span>
				</a>
				<h1 class="text-2xl font-semibold text-[var(--c-text-strong)]">{{ 'Add repository' | tr }}</h1>
			</div>
		</div>
	`,
})
export class ProjectRepositoryComponent {
	protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
}
