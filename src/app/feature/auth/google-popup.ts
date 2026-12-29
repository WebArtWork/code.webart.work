import { getFirebaseApp } from './firebase';
import type { GoogleTokens } from './desktop-google-auth';

/** What Google is asked: the account of `email` without choosing, or a choice of accounts. */
export function googleParameters(email?: string): Record<string, string> {
	return email ? { login_hint: email } : { prompt: 'select_account' };
}

/**
 * Google's own tokens for connecting a computer. The website cannot reuse its saved sign-in for this, but with the
 * email of the signed-in person Google usually asks nothing.
 */
export async function googlePopupTokens(email?: string): Promise<GoogleTokens> {
	const [app, { getAuth, GoogleAuthProvider, signInWithPopup }] = await Promise.all([getFirebaseApp(), import('firebase/auth')]);
	const provider = new GoogleAuthProvider();
	provider.setCustomParameters(googleParameters(email));
	const credential = GoogleAuthProvider.credentialFromResult(await signInWithPopup(getAuth(app), provider));

	return { idToken: credential?.idToken, accessToken: credential?.accessToken };
}
