import { Component, signal } from '@angular/core';
import { ButtonDirective } from '@wawjs/ngx-ui';
import { getFirebaseApp } from '../../feature/auth/firebase';
import { TrPipe } from '../../shared/translate/tr.pipe';

/**
 * Links a server without a browser: signs in with Google here and shows a code for `waw-code-device link`. The code is
 * the Google ID token, valid for one hour, so whoever has it can sign in as this person: the page says where it goes.
 */
@Component({
	imports: [ButtonDirective, TrPipe],
	template: `
		<div class="app-page flex flex-1 items-center justify-center">
			<section class="app-card w-full max-w-lg p-6 sm:p-8" aria-labelledby="link-title">
				<h1 id="link-title" class="text-2xl font-semibold text-[var(--c-text-strong)]">{{ 'Connect a server to your account' | tr }}</h1>

				@if (code()) {
					<p class="mt-3 text-sm">{{ 'Paste this code in the terminal of your server, where waw-code-device asks for it. It works for one hour.' | tr }}</p>
					<textarea
						class="theme-focus mono mt-4 h-32 w-full resize-none break-all rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-primary)] p-3 text-xs"
						readonly
						[value]="code()"
						[attr.aria-label]="'Code' | tr"
						(focus)="$any($event.target).select()"
					></textarea>
					<button class="mt-3" wbutton icon="content_copy" [isMultipleClicksAllowed]="true" (wClick)="copy()">{{ (copied() ? 'Copied' : 'Copy') | tr }}</button>
				} @else {
					<p class="mt-3 text-sm">{{ 'Run this on the server, then sign in here to get a code.' | tr }}</p>
					<p class="mono mt-2 rounded-xl bg-[var(--c-bg-tertiary)] p-3 text-sm">sudo waw-code-device link</p>
					<button class="mt-4" wbutton icon="login" [loading]="busy()" (wClick)="signIn()">{{ 'Sign in with Google' | tr }}</button>
				}

				<div class="app-alert mt-5">
					<span class="material-symbols-outlined text-[20px]" aria-hidden="true">warning</span>
					<p>{{ 'Only continue if you started this on your own server. Never send the code to anyone: it signs in to your account.' | tr }}</p>
				</div>
				@if (error(); as message) {
					<p class="mt-3 text-sm text-red-600" role="alert">{{ message | tr }}</p>
				}
			</section>
		</div>
	`,
})
export class LinkDeviceComponent {
	protected readonly code = signal('');
	protected readonly busy = signal(false);
	protected readonly copied = signal(false);
	protected readonly error = signal('');

	protected async signIn(): Promise<void> {
		this.busy.set(true);
		this.error.set('');

		try {
			const [app, { getAuth, GoogleAuthProvider, signInWithPopup }] = await Promise.all([getFirebaseApp(), import('firebase/auth')]);
			const result = await signInWithPopup(getAuth(app), new GoogleAuthProvider());
			const token = GoogleAuthProvider.credentialFromResult(result)?.idToken;

			if (!token) {
				throw new Error('No Google credential');
			}

			this.code.set(`waw1.${token}`);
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

	protected async copy(): Promise<void> {
		try {
			await navigator.clipboard.writeText(this.code());
			this.copied.set(true);
			setTimeout(() => this.copied.set(false), 1500);
		} catch {
			// The clipboard can be blocked: the code stays on screen to copy by hand.
		}
	}
}
