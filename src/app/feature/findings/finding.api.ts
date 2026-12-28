import { environment } from '../../../environments/environment';
import { getDb } from '../auth/firebase';
import type { ProjectOwner } from '../projects/account-projects.api';
import { toWrongFinding, type WrongFinding } from './finding.model';

const _collection = async (owner: ProjectOwner, projectId: string) => {
	const [{ collection }, db] = await Promise.all([import('firebase/firestore'), getDb()]);
	const [group, id] = 'orgId' in owner ? ['orgs', owner.orgId] : ['users', owner.uid];

	return collection(db, 'agentApps', environment.appId, group, id, 'projects', projectId, 'findings');
};

/** Listens to the wrong findings of a project. Returns the function that stops listening. */
export async function watchFindings(owner: ProjectOwner, projectId: string, onChange: (marks: WrongFinding[]) => void, onError: (error: unknown) => void): Promise<() => void> {
	const [{ onSnapshot }, collection] = await Promise.all([import('firebase/firestore'), _collection(owner, projectId)]);

	return onSnapshot(collection, (snapshot) => onChange(snapshot.docs.map((item) => toWrongFinding(item.id, item.data())).filter((mark) => mark !== null)), onError);
}

export async function addFinding(owner: ProjectOwner, projectId: string, mark: Omit<WrongFinding, 'id'>): Promise<void> {
	const [{ addDoc, serverTimestamp }, collection] = await Promise.all([import('firebase/firestore'), _collection(owner, projectId)]);

	await addDoc(collection, { ...mark, createdAt: serverTimestamp() });
}

export async function deleteFinding(owner: ProjectOwner, projectId: string, id: string): Promise<void> {
	const [{ deleteDoc, doc }, collection] = await Promise.all([import('firebase/firestore'), _collection(owner, projectId)]);

	await deleteDoc(doc(collection, id));
}
