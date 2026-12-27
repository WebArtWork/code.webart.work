import { environment } from '../../../environments/environment';
import { getDb } from '../auth/firebase';
import type { ProjectOwner } from '../projects/account-projects.api';
import { toIssueState, type IssueState } from './issue-state.utils';

const _collection = async (owner: ProjectOwner, projectId: string) => {
	const [{ collection }, db] = await Promise.all([import('firebase/firestore'), getDb()]);
	const [group, id] = 'orgId' in owner ? ['orgs', owner.orgId] : ['users', owner.uid];

	return collection(db, 'agentApps', environment.appId, group, id, 'projects', projectId, 'issues');
};

/** Listens to the states of a project's issues, by issue key. Returns the function that stops listening. */
export async function watchIssueStates(
	owner: ProjectOwner,
	projectId: string,
	onChange: (states: Record<string, IssueState>) => void,
	onError: (error: unknown) => void,
): Promise<() => void> {
	const [{ onSnapshot }, collection] = await Promise.all([import('firebase/firestore'), _collection(owner, projectId)]);

	return onSnapshot(
		collection,
		(snapshot) => onChange(Object.fromEntries(snapshot.docs.map((item) => [item.id, toIssueState(item.data()['state'])]))),
		onError,
	);
}

export async function saveIssueState(owner: ProjectOwner, projectId: string, key: string, state: IssueState): Promise<void> {
	const [{ doc, serverTimestamp, setDoc }, collection] = await Promise.all([import('firebase/firestore'), _collection(owner, projectId)]);

	await setDoc(doc(collection, key), { state, updatedAt: serverTimestamp() });
}
