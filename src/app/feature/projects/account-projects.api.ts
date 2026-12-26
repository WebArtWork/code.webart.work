import { environment } from '../../../environments/environment';
import { getDb } from '../auth/firebase';
import { toAccountProject, type AccountProject } from './account-projects.utils';

const _collection = async (uid: string) => {
	const [{ collection }, db] = await Promise.all([import('firebase/firestore'), getDb()]);

	return collection(db, 'agentApps', environment.appId, 'users', uid, 'projects');
};

/** Listens to the account's projects, newest first. Returns the function that stops listening. */
export async function watchProjects(
	uid: string,
	onChange: (projects: AccountProject[]) => void,
	onError: (error: unknown) => void,
): Promise<() => void> {
	const [{ onSnapshot, orderBy, query }, collection] = await Promise.all([
		import('firebase/firestore'),
		_collection(uid),
	]);

	return onSnapshot(
		query(collection, orderBy('updatedAt', 'desc')),
		(snapshot) =>
			onChange(
				snapshot.docs
					.map((item) => toAccountProject(item.id, item.data()))
					.filter((project): project is AccountProject => project !== null),
			),
		onError,
	);
}

/**
 * Saves a new project. The deployed rule for this collection still asks for `agentUrl` and
 * `sessionIds` (webart.work, firestore.rules), so they are filled with the default agent and no sessions.
 */
export async function addProject(uid: string, name: string): Promise<string> {
	const [{ addDoc, serverTimestamp }, collection] = await Promise.all([
		import('firebase/firestore'),
		_collection(uid),
	]);

	const added = await addDoc(collection, {
		name,
		agentUrl: environment.defaultAgentUrl,
		sessionIds: [],
		createdAt: serverTimestamp(),
		updatedAt: serverTimestamp(),
	});

	return added.id;
}

/** Notes a session on its project, which also moves the project to the top of the list. */
export async function addProjectSession(uid: string, id: string, sessionId: string): Promise<void> {
	const [{ arrayUnion, doc, serverTimestamp, updateDoc }, collection] = await Promise.all([
		import('firebase/firestore'),
		_collection(uid),
	]);

	await updateDoc(doc(collection, id), { sessionIds: arrayUnion(sessionId), updatedAt: serverTimestamp() });
}
