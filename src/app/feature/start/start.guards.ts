import { Injector, inject, runInInjectionContext } from '@angular/core';
import { CanActivateFn, GuardResult, Router } from '@angular/router';
import { firstValueFrom, isObservable } from 'rxjs';
import { aiConnectedGuard, AiAgentStore } from '@wawjs/ai-ngx';
import { AuthService } from '../auth/auth.service';
import { isDesktopApp } from '../auth/desktop-google-auth';
import { StartService } from './start.service';

/**
 * Pages that talk to the agent: like aiConnectedGuard, but the desktop app first connects to the
 * wawCode of this computer by itself, so nobody pastes an address and a token.
 */
export const agentGuard: CanActivateFn = async (route, state) => {
	const injector = inject(Injector);

	const start = inject(StartService);
	const connected = await start.connect();
	const sessionId = route.paramMap.get('id');

	if (sessionId) {
		await start.openSession(sessionId).catch(() => undefined);
	}

	if (connected || injector.get(AiAgentStore).connected()) {
		return true;
	}

	const fallback = runInInjectionContext(injector, () => aiConnectedGuard(route, state));

	return isObservable(fallback) ? firstValueFrom(fallback) : (fallback as GuardResult | Promise<GuardResult>);
};

/**
 * The home page in the desktop app is the chat: signed in, it opens a session of this computer's
 * agent; signed out, it asks to sign in and comes back here. In a browser the landing page shows.
 */
export const desktopHomeGuard: CanActivateFn = async () => {
	if (!isDesktopApp()) {
		return true;
	}

	const auth = inject(AuthService);
	const router = inject(Router);
	const start = inject(StartService);

	try {
		await auth.whenReady();

		if (!auth.signedIn()) {
			return router.createUrlTree(['/auth'], { queryParams: { next: '/' } });
		}

		if (await start.connect()) {
			const path = await start.chatPath();

			if (path) {
				return router.parseUrl(path);
			}
		}
	} catch (error) {
		// Whatever went wrong while starting the agent, the desktop app never falls back to the landing page.
		console.error(error);
	}

	// No agent yet (first run: the setup card installs one) or it does not answer: the connect page.
	return router.createUrlTree(['/connect'], { queryParams: { next: '/' } });
};
