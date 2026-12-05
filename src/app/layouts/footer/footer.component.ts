import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { companyProfile } from '../../feature/company/company.data';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** The footer of the public pages. */
@Component({
	selector: 'app-footer',
	imports: [RouterLink, TrPipe],
	template: `
		<footer class="border-t border-[var(--c-border)] bg-[var(--c-bg-secondary)]">
			<div
				class="mx-auto grid max-w-[var(--container)] gap-8 px-4 py-10 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:grid-cols-[minmax(0,1.4fr)_minmax(12rem,0.6fr)] sm:px-6"
			>
				<div>
					<p class="text-lg font-semibold text-[var(--c-text-strong)]">
						{{ company.name }}
					</p>
					<p class="mt-2 max-w-xl text-sm leading-7 text-[var(--c-text)]">
						{{
							'The wawCode coding agent for the Web Art Work and IT Kamianets frameworks.'
								| tr
						}}
					</p>
					<p class="mt-4 text-sm text-[var(--c-text-muted)]">
						&copy; {{ year }} {{ company.name }}. <span>{{ 'MIT license.' | tr }}</span>
					</p>
				</div>
				<nav aria-labelledby="footer-nav-title">
					<p
						id="footer-nav-title"
						class="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--c-text-muted)]"
					>
						{{ 'Pages' | tr }}
					</p>
					<ul class="mt-2">
						<li>
							<a class="footer-link theme-focus" routerLink="/">{{ 'Home' | tr }}</a>
						</li>
						<li>
							<a class="footer-link theme-focus" routerLink="/auth">{{
								'Sign in' | tr
							}}</a>
						</li>
						<li>
							<a
								class="footer-link theme-focus"
								href="https://ai.itkamianets.com/constructors/app"
								>{{ 'AI Framework' | tr }}</a
							>
						</li>
					</ul>
				</nav>
			</div>
		</footer>
	`,
	styles: `
		.footer-link {
			display: inline-flex;
			align-items: center;
			min-height: 2.75rem;
			border-radius: 0.375rem;
			font-weight: 500;
			color: var(--c-text-strong);
			text-underline-offset: 4px;

			&:hover {
				text-decoration: underline;
			}
		}
	`,
})
export class FooterComponent {
	protected readonly company = companyProfile;
	protected readonly year = new Date().getFullYear();
}
