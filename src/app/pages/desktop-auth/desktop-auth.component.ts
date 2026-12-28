import { NgOptimizedImage } from '@angular/common';
import { Component, signal } from '@angular/core';
import { TranslateDirective } from '@wawjs/ngx-translate';
import { ButtonDirective } from '@wawjs/ngx-ui';
import {
	desktopAuthRequest,
	returnToDesktopApp,
} from '../../feature/auth/desktop-google-auth';
import { getFirebaseApp } from '../../feature/auth/firebase';

/**
 * Opened in the system browser by the desktop app and by `waw-code-device link`: signs in with the Google pop-up (which does not
 * work inside the desktop app) and sends the Google tokens back to it.
 */
@Component({
	imports: [NgOptimizedImage, ButtonDirective, TranslateDirective],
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
					<span translate>Connect this computer to wawCode</span>
				</h1>

				@if (request) {
					<p class="mt-3 text-sm leading-6 text-[var(--c-text)]" translate>
						Choose your Google account to connect the wawCode app or device on this computer. Google asks also when you are signed in here.
					</p>

					@if (error(); as message) {
						<div class="app-alert mt-6 text-left" role="alert">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true"
								>error</span
							>
							<p [translate]="message">{{ message }}</p>
						</div>
					}

					<button
						wbutton
						class="mt-6 w-full"
						icon="login"
						[loading]="busy()"
						(wClick)="signIn()"
					>
						<span translate>Sign in with Google</span>
					</button>
					<button wbutton class="mt-3 w-full" type="secondary" [text]="true" (wClick)="cancel()">
						<span translate>Cancel</span>
					</button>
				} @else {
					<p class="mt-3 text-sm leading-6 text-[var(--c-text)]" translate>
						This link has expired. Start again on the computer you want to connect.
					</p>
				}
			</section>
		</div>
	`,
})
export class DesktopAuthComponent {
	protected readonly request =
		typeof window === 'undefined'
			? null
			: desktopAuthRequest(new URLSearchParams(window.location.search));
	protected readonly busy = signal(false);
	protected readonly error = signal('');

	protected async signIn() {
		if (!this.request || this.busy()) {
			return;
		}

		this.error.set('');
		this.busy.set(true);

		try {
			const [app, { getAuth, GoogleAuthProvider, signInWithPopup }] = await Promise.all([
				getFirebaseApp(),
				import('firebase/auth'),
			]);
			const result = await signInWithPopup(getAuth(app), new GoogleAuthProvider());
			const credential = GoogleAuthProvider.credentialFromResult(result);

			if (!credential?.idToken && !credential?.accessToken) {
				throw new Error('No Google credential');
			}

			returnToDesktopApp(this.request, {
				idToken: credential.idToken,
				accessToken: credential.accessToken,
			});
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
		if (this.request) {
			returnToDesktopApp(this.request, { error: 'cancelled' });
		}
	}
}
