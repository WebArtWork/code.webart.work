import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { HostService } from '../host/host.service';
import { AuthService } from './auth.service';

/**
 * Screens that need a Google account send everyone else to the sign-in page and back. On a server host
 * (the site served by `ai-host serve`) the host key also signs in: Google sign-in needs a domain that
 * Firebase knows, and the server may still answer on its IP only.
 */
export const signedInGuard: CanActivateFn = async (_route, state) => {
	const auth = inject(AuthService);
	const host = inject(HostService);
	const router = inject(Router);

	await Promise.all([auth.whenReady(), host.whenReady()]);

	if (auth.signedIn() || host.serverSignedIn()) {
		return true;
	}
	return host.server()
		? router.createUrlTree(['/computer'])
		: router.createUrlTree(['/auth'], { queryParams: { next: state.url } });
};

/** The host page: signed in with Google, or on a server host, where the page asks for the host key. */
export const hostPageGuard: CanActivateFn = async (_route, state) => {
	const auth = inject(AuthService);
	const host = inject(HostService);
	const router = inject(Router);

	await Promise.all([auth.whenReady(), host.whenReady()]);

	return auth.signedIn() || host.server()
		? true
		: router.createUrlTree(['/auth'], { queryParams: { next: state.url } });
};

/** The sign-in page itself is for signed-out users only. */
export const signedOutGuard: CanActivateFn = async () => {
	const auth = inject(AuthService);
	const router = inject(Router);

	await auth.whenReady();

	return auth.signedIn() ? router.createUrlTree(['/projects']) : true;
};
