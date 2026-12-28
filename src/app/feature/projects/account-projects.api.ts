import { environment } from '../../../environments/environment';
import { getDb } from '../auth/firebase';
import { toAccountProject, type AccountProject } from './account-projects.utils';

/** The account's own projects, or those an organization shares. */
export type ProjectOwner = { uid: string } | { orgId: string };

const _collection = async (owner: ProjectOwner) => {
	const [{ collection }, db] = await Promise.all([import('firebase/firestore'), getDb()]);
	const [group, id] = 'orgId' in owner ? ['orgs', owner.orgId] : ['users', owner.uid];

	return collection(db, 'agentApps', environment.appId, group, id, 'projects');
};

/** Listens to the account's projects, newest first. Returns the function that stops listening. */
export async function watchProjects(
	owner: ProjectOwner,
	onChange: (projects: AccountProject[]) => void,
	onError: (error: unknown) => void,
): Promise<() => void> {
	const [{ onSnapshot, orderBy, query }, collection] = await Promise.all([
		import('firebase/firestore'),
		_collection(owner),
	]);
	const orgId = 'orgId' in owner ? owner.orgId : undefined;

	return onSnapshot(
		query(collection, orderBy('updatedAt', 'desc')),
		(snapshot) =>
			onChange(
				snapshot.docs
					.map((item) => {
						const project = toAccountProject(item.id, item.data());

						// A change still on its way has no server time yet: it is the latest one.
						return project && { ...project, orgId, at: item.data()['updatedAt']?.toMillis() ?? Date.now() };
					})
					.filter((project) => project !== null),
			),
		onError,
	);
}

/**
 * Saves a new project. The rule of the account's own projects still asks for `agentUrl` (webart.work,
 * firestore.rules), so it is filled with the default agent; an organization's projects have none.
 */
export async function addProject(owner: ProjectOwner, name: string): Promise<string> {
	const [{ addDoc, serverTimestamp }, collection] = await Promise.all([
		import('firebase/firestore'),
		_collection(owner),
	]);

	const added = await addDoc(collection, {
		name,
		...('uid' in owner ? { agentUrl: environment.defaultAgentUrl } : {}),
		sessionIds: [],
		createdAt: serverTimestamp(),
		updatedAt: serverTimestamp(),
	});

	return added.id;
}

/** Notes a session on its project, which also moves the project to the top of the list. */
export async function addProjectSession(owner: ProjectOwner, id: string, sessionId: string): Promise<void> {
	const [{ arrayUnion, doc, serverTimestamp, updateDoc }, collection] = await Promise.all([
		import('firebase/firestore'),
		_collection(owner),
	]);

	await updateDoc(doc(collection, id), { sessionIds: arrayUnion(sessionId), updatedAt: serverTimestamp() });
}

/** Names one session; the names of the others stay, also when two members name sessions at once. */
export async function nameProjectSession(owner: ProjectOwner, id: string, sessionId: string, name: string): Promise<void> {
	const [{ doc, FieldPath, serverTimestamp, updateDoc }, collection] = await Promise.all([import('firebase/firestore'), _collection(owner)]);

	await updateDoc(doc(collection, id), new FieldPath('sessionNames', sessionId), name, 'updatedAt', serverTimestamp());
}

/** Adds and removes repositories one by one, so that two members changing them at once lose nothing. */
export async function changeRepositories(owner: ProjectOwner, id: string, change: { add: readonly string[] } | { remove: readonly string[] }): Promise<void> {
	const [{ arrayRemove, arrayUnion, doc, serverTimestamp, updateDoc }, collection] = await Promise.all([import('firebase/firestore'), _collection(owner)]);

	await updateDoc(doc(collection, id), { repositories: 'add' in change ? arrayUnion(...change.add) : arrayRemove(...change.remove), updatedAt: serverTimestamp() });
}

/** Deletes the project. Its sessions stay with the agents that ran them. */
export async function deleteProject(owner: ProjectOwner, id: string): Promise<void> {
	const [{ deleteDoc, doc }, collection] = await Promise.all([import('firebase/firestore'), _collection(owner)]);

	await deleteDoc(doc(collection, id));
}

export async function renameProject(owner: ProjectOwner, id: string, name: string): Promise<void> {
	const [{ doc, serverTimestamp, updateDoc }, collection] = await Promise.all([import('firebase/firestore'), _collection(owner)]);

	await updateDoc(doc(collection, id), { name, updatedAt: serverTimestamp() });
}
