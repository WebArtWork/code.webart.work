import { isPlatformBrowser } from '@angular/common';
import { computed, inject, PLATFORM_ID, Service, signal } from '@angular/core';
import type { Auth, User } from 'firebase/auth';
import { desktopGoogleTokens, isDesktopApp } from './desktop-google-auth';
import { getFirebaseApp } from './firebase';

/** What the app shows of the signed-in Google account. */
export interface Account {
	uid: string;
	name: string;
	email: string;
	photoUrl: string;
}

/**
 * Google sign-in through Firebase Auth. Every screen past the sign-in page needs an account: the
 * user's settings and saved agent addresses are stored under it in Firestore. During prerender nobody
 * is signed in and Firebase is never loaded.
 */
@Service()
export class AuthService {
	private _auth?: Auth;
	private _resolveReady!: () => void;
	private readonly _ready = new Promise<void>((resolve) => (this._resolveReady = resolve));
	private readonly _user = signal<User | null>(null);

	readonly account = computed<Account | null>(() => {
		const user = this._user();

		return user
			? {
					uid: user.uid,
					name: user.displayName ?? '',
					email: user.email ?? '',
					photoUrl: user.photoURL ?? '',
				}
			: null;
	});
	readonly signedIn = computed(() => this._user() !== null);
	readonly busy = signal(false);
	readonly error = signal('');

	constructor() {
		if (isPlatformBrowser(inject(PLATFORM_ID))) {
			void this._start();
		} else {
			this._resolveReady();
		}
	}

	/** Resolves once Firebase has told whether someone is signed in. */
	whenReady() {
		return this._ready;
	}

	async signInWithGoogle(): Promise<boolean> {
		this.error.set('');
		this.busy.set(true);

		try {
			await this._ready;
			const { GoogleAuthProvider, signInWithCredential, signInWithPopup } =
				await import('firebase/auth');

			if (isDesktopApp()) {
				// The pop-up does not work in the desktop app: Google sign-in runs in the system browser.
				const { idToken, accessToken } = await desktopGoogleTokens();

				await signInWithCredential(
					this._auth!,
					GoogleAuthProvider.credential(idToken ?? null, accessToken ?? null),
				);
			} else {
				await signInWithPopup(this._auth!, new GoogleAuthProvider());
			}

			return true;
		} catch (error) {
			const code = (error as { code?: string }).code;

			if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
				this.error.set(
					code === 'auth/popup-blocked'
						? 'The browser blocked the sign-in window. Allow pop-ups for this site and try again.'
						: 'Sign in failed. Please try again.',
				);
			}

			return false;
		} finally {
			this.busy.set(false);
		}
	}

	async signOut(): Promise<void> {
		await this._ready;
		const { signOut } = await import('firebase/auth');

		await signOut(this._auth!);
	}

	private async _start() {
		try {
			const [app, { getAuth, onAuthStateChanged }] = await Promise.all([
				getFirebaseApp(),
				import('firebase/auth'),
			]);

			this._auth = getAuth(app);
			onAuthStateChanged(this._auth, (user) => {
				this._user.set(user);
				this._resolveReady();
			});
		} catch (error) {
			// Firebase could not load (offline, blocked): the sign-in page shows the error.
			console.error(error);
			this.error.set('Sign-in is not available right now. Check the connection and reload.');
			this._resolveReady();
		}
	}
}
