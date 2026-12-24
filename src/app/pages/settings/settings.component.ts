import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** Settings as tabs: the agent connection and remote launch, each shown under the tab bar. */
@Component({
	imports: [RouterLink, RouterLinkActive, RouterOutlet, TrPipe],
	template: `
		<div class="app-page head">
			<h1 class="text-3xl font-semibold tracking-[-0.03em] text-[var(--c-text-strong)]">{{ 'Settings' | tr }}</h1>
			<nav class="mt-6 flex gap-1 border-b border-[var(--c-border)]" [attr.aria-label]="'Settings' | tr">
				<a class="tab theme-interactive theme-focus" routerLink="agent" routerLinkActive="tab--active" ariaCurrentWhenActive="page" queryParamsHandling="preserve">{{ 'Agent' | tr }}</a>
				<a class="tab theme-interactive theme-focus" routerLink="remote" routerLinkActive="tab--active" ariaCurrentWhenActive="page">{{ 'Remote launch' | tr }}</a>
			</nav>
		</div>
		<router-outlet />
	`,
	styles: `
		.head {
			max-width: 48rem;
			padding-bottom: 0;
		}

		.tab {
			display: inline-flex;
			align-items: center;
			min-height: 2.75rem;
			padding: 0 1rem;
			border-bottom: 2px solid transparent;
			font-weight: 500;
			color: var(--c-text);
		}

		.tab--active {
			border-bottom-color: var(--c-accent);
			color: var(--c-text-strong);
		}

		/* The tabs' pages bring their own page box: line it up with the tab bar. */
		:host ::ng-deep router-outlet + * > .app-page {
			max-width: 48rem;
			padding-top: 1.5rem;
		}

		/* The tab already names the page. */
		:host ::ng-deep router-outlet + * > .app-page > h1 {
			display: none;
		}
	`,
})
export class SettingsComponent {}
