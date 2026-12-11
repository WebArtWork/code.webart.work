import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { companyProfile } from '../../feature/company/company.data';
import { ShellService } from '../../feature/shell/shell.service';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** The slim bar on a narrow screen, where the sidebar is a drawer: the menu button and the name. */
@Component({
	selector: 'app-shell-bar',
	imports: [RouterLink, TrPipe],
	host: { class: 'flex shrink-0 items-center gap-2 border-b border-[var(--c-border)] bg-[var(--c-bg-secondary)] px-2 py-2 lg:hidden' },
	template: `
		<button
			class="theme-interactive theme-focus inline-flex h-11 w-11 items-center justify-center rounded-xl text-[var(--c-text-strong)] hover:bg-[var(--c-bg-tertiary)]"
			[attr.aria-label]="'Open menu' | tr"
			[attr.aria-expanded]="shell.drawer()"
			(click)="shell.toggleDrawer(true)"
			type="button"
		>
			<span class="material-symbols-outlined text-[24px]" aria-hidden="true">menu</span>
		</button>
		<a class="theme-focus flex items-center gap-2 rounded-md" routerLink="/projects">
			<img class="h-7 w-7" src="logo.png" alt="" width="28" height="28" />
			<span class="font-semibold text-[var(--c-text-strong)]">{{ company.name }}</span>
		</a>
	`,
})
export class ShellBarComponent {
	protected readonly shell = inject(ShellService);
	protected readonly company = companyProfile;
}
