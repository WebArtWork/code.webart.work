import { environment } from '../../../environments/environment';
import { getDb } from '../auth/firebase';

/** The person's profile, or an organization. */
export type GithubAccountsOwner = { uid: string } | { orgId: string };

/** Adds and removes names one by one, so that two members changing them at once lose nothing. */
export async function changeGithubAccounts(owner: GithubAccountsOwner, change: { add: readonly string[] } | { remove: readonly string[] }): Promise<void> {
	const [{ arrayRemove, arrayUnion, doc, serverTimestamp, setDoc }, db] = await Promise.all([import('firebase/firestore'), getDb()]);
	const [group, id] = 'orgId' in owner ? ['orgs', owner.orgId] : ['users', owner.uid];

	await setDoc(
		doc(db, 'agentApps', environment.appId, group, id),
		{ githubAccounts: 'add' in change ? arrayUnion(...change.add) : arrayRemove(...change.remove), updatedAt: serverTimestamp() },
		{ merge: true },
	);
}
