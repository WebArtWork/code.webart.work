import { environment } from '../../../environments/environment';
import { getDb } from '../auth/firebase';
import type { AccountSettings } from './settings.interface';

const _ref = async (uid: string) => {
	const [{ doc }, db] = await Promise.all([import('firebase/firestore'), getDb()]);

	return doc(db, 'agentApps', environment.appId, 'users', uid);
};

/**
 * Listens to the account's settings document. `onChange` gets the raw data, or null when the account
 * has none yet. Returns the function that stops listening.
 */
export async function watchSettings(
	uid: string,
	onChange: (data: unknown) => void,
	onError: (error: unknown) => void,
): Promise<() => void> {
	const [{ onSnapshot }, ref] = await Promise.all([import('firebase/firestore'), _ref(uid)]);

	return onSnapshot(
		ref,
		(snapshot) => onChange(snapshot.exists() ? snapshot.data() : null),
		onError,
	);
}

/** Writes changed fields; the rules allow only `theme`, `language`, `githubAccounts` and `updatedAt`. */
export async function saveSettings(uid: string, patch: AccountSettings): Promise<void> {
	const [{ serverTimestamp, setDoc }, ref] = await Promise.all([
		import('firebase/firestore'),
		_ref(uid),
	]);

	await setDoc(ref, { ...patch, updatedAt: serverTimestamp() }, { merge: true });
}
