import { environment } from '../../../environments/environment';
import { getDb } from '../auth/firebase';
import type { SavedAgent } from './saved-agents.interface';
import {
	cleanAgentName,
	normalizeAgentUrl,
	savedAgentId,
	toSavedAgent,
} from './saved-agents.utils';

/** The account keeps at most this many addresses on screen. */
const LIMIT = 20;

const _collection = async (uid: string) => {
	const [{ collection }, db] = await Promise.all([import('firebase/firestore'), getDb()]);

	return collection(db, 'agentApps', environment.appId, 'users', uid, 'agents');
};

/** Listens to the account's saved agents. Returns the function that stops listening. */
export async function watchSavedAgents(
	uid: string,
	onChange: (agents: SavedAgent[]) => void,
	onError: (error: unknown) => void,
): Promise<() => void> {
	const [{ limit, onSnapshot, orderBy, query }, collection] = await Promise.all([
		import('firebase/firestore'),
		_collection(uid),
	]);

	return onSnapshot(
		query(collection, orderBy('updatedAt', 'desc'), limit(LIMIT)),
		(snapshot) =>
			onChange(
				snapshot.docs
					.map((item) => toSavedAgent(item.id, item.data()))
					.filter((agent): agent is SavedAgent => agent !== null),
			),
		onError,
	);
}

/** Saves an address (and the agent's name) to the account; the same address updates its entry. */
export async function saveAgent(uid: string, url: string, name: string): Promise<void> {
	const clean = normalizeAgentUrl(url);

	if (!clean) {
		return;
	}

	const [{ doc, serverTimestamp, setDoc }, collection] = await Promise.all([
		import('firebase/firestore'),
		_collection(uid),
	]);

	await setDoc(doc(collection, savedAgentId(clean)), {
		url: clean,
		name: cleanAgentName(name),
		updatedAt: serverTimestamp(),
	});
}

export async function removeAgent(uid: string, id: string): Promise<void> {
	const [{ deleteDoc, doc }, collection] = await Promise.all([
		import('firebase/firestore'),
		_collection(uid),
	]);

	await deleteDoc(doc(collection, id));
}
