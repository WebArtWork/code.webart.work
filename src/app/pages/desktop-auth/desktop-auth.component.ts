import { NgOptimizedImage } from '@angular/common';
import { afterNextRender, Component, inject, signal } from '@angular/core';
import { ButtonDirective } from '@wawjs/ngx-ui';
import {
	desktopAuthRequest,
	returnToDesktopApp,
} from '../../feature/auth/desktop-google-auth';
import { AuthService } from '../../feature/auth/auth.service';
import { googlePopupTokens } from '../../feature/auth/google-popup';
import { TrPipe } from '../../shared/translate/tr.pipe';

/**
 * Opened in the system browser by the desktop app and by `waw-code-device link`: signs in with the Google pop-up (which does not
 * work inside the desktop app) and sends the Google tokens back to it.
 */
@Component({
	imports: [NgOptimizedImage, ButtonDirective, TrPipe],
	template: `
		<div class="app-page flex flex-1 items-center justify-center">
			<section class="app-card w-full max-w-md p-8 text-center" aria-labelledby="desktop-auth-title">
				<img
					class="mx-auto h-14 w-auto"
					alt=""
					ngSrc="logo.png"
					width="56"
					height="56"
					priority
				/>
				<h1
					id="desktop-auth-title"
					class="mt-5 text-2xl font-semibold tracking-[-0.02em] text-[var(--c-text-strong)]"
				>
					<span>{{ 'Connect this computer to wawCode' | tr }}</span>
				</h1>

				@if (request()) {
					<p class="mt-3 text-sm leading-6 text-[var(--c-text)]">
						{{ 'The wawCode app or device on this computer gets its own sign-in to your account. A Google window may open for a moment.' | tr }}
					</p>

					@if (error(); as message) {
						<div class="app-alert mt-6 text-left" role="alert">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true"
								>error</span
							>
							<p>{{ message | tr }}</p>
						</div>
					}

					@if (account()?.email; as email) {
						<p class="mt-5 break-all text-sm font-semibold text-[var(--c-text-strong)]">{{ email }}</p>
					}
					<button
						wbutton
						class="mt-6 w-full"
						icon="login"
						[loading]="busy()"
						(wClick)="signIn(account()?.email)"
					>
						@if (account()?.email) {
							<span>{{ 'Connect with this account' | tr }}</span>
						} @else {
							<span>{{ 'Sign in with Google' | tr }}</span>
						}
					</button>
					@if (account()?.email) {
						<button wbutton class="mt-3 w-full" type="secondary" [text]="true" (wClick)="signIn()">
							<span>{{ 'Use another account' | tr }}</span>
						</button>
					}
					<button wbutton class="mt-3 w-full" type="secondary" [text]="true" (wClick)="cancel()">
						<span>{{ 'Cancel' | tr }}</span>
					</button>
				} @else if (request() === null) {
					<p class="mt-3 text-sm leading-6 text-[var(--c-text)]">
						{{ 'This link has expired. Start again on the computer you want to connect.' | tr }}
					</p>
				}
			</section>
		</div>
	`,
})
export class DesktopAuthComponent {
	protected readonly request = signal<ReturnType<typeof desktopAuthRequest> | undefined>(undefined);
	protected readonly account = inject(AuthService).account;
	protected readonly busy = signal(false);
	protected readonly error = signal('');

	constructor() {
		// The prerendered shell has no connection request. Read the live query after the first render.
		afterNextRender(() => {
			this.request.set(desktopAuthRequest(new URLSearchParams(window.location.search)));
		});
	}

	protected async signIn(email?: string) {
		const request = this.request();
		if (!request || this.busy()) {
			return;
		}

		this.error.set('');
		this.busy.set(true);

		try {
			const tokens = await googlePopupTokens(email);

			if (!tokens.idToken && !tokens.accessToken) {
				throw new Error('No Google credential');
			}

			returnToDesktopApp(request, tokens);
		} catch (error) {
			const code = (error as { code?: string }).code;

			if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
				this.error.set(
					code === 'auth/popup-blocked'
						? 'The browser blocked the sign-in window. Allow pop-ups for this site and try again.'
						: 'Sign in failed. Please try again.',
				);
			}
		} finally {
			this.busy.set(false);
		}
	}

	protected cancel() {
		const request = this.request();
		if (request) {
			returnToDesktopApp(request, { error: 'cancelled' });
		}
	}
}
