import { environment } from '../../../environments/environment';
import { getDb } from '../auth/firebase';
import { toOrganization, type Organization } from './organizations.utils';

/** Organizations are shared by their members, so they are not under one account's document. */
const _collection = async () => {
	const [{ collection }, db] = await Promise.all([import('firebase/firestore'), getDb()]);

	return collection(db, 'agentApps', environment.appId, 'orgs');
};

const _doc = async (id: string) => {
	const [{ doc }, collection] = await Promise.all([import('firebase/firestore'), _collection()]);

	return doc(collection, id);
};

/** Listens to the organizations this email is a member of. Returns the function that stops listening. */
export async function watchOrganizations(
	email: string,
	onChange: (organizations: Organization[]) => void,
	onError: (error: unknown) => void,
): Promise<() => void> {
	const [{ onSnapshot, query, where }, collection] = await Promise.all([import('firebase/firestore'), _collection()]);

	return onSnapshot(
		query(collection, where('members', 'array-contains', email)),
		(snapshot) =>
			onChange(
				snapshot.docs
					.map((item) => toOrganization(item.id, item.data()))
					.filter((item): item is Organization => item !== null)
					.sort((a, b) => a.name.localeCompare(b.name)),
			),
		onError,
	);
}

export async function createOrganization(uid: string, email: string, name: string): Promise<void> {
	const [{ addDoc, serverTimestamp }, collection] = await Promise.all([import('firebase/firestore'), _collection()]);

	await addDoc(collection, {
		name,
		ownerUid: uid,
		ownerEmail: email,
		members: [email],
		createdAt: serverTimestamp(),
		updatedAt: serverTimestamp(),
	});
}

export async function renameOrganization(id: string, name: string): Promise<void> {
	const [{ serverTimestamp, updateDoc }, ref] = await Promise.all([import('firebase/firestore'), _doc(id)]);

	await updateDoc(ref, { name, updatedAt: serverTimestamp() });
}

export async function addMember(id: string, email: string): Promise<void> {
	const [{ arrayUnion, serverTimestamp, updateDoc }, ref] = await Promise.all([import('firebase/firestore'), _doc(id)]);

	await updateDoc(ref, { members: arrayUnion(email), updatedAt: serverTimestamp() });
}

/** The owner removes a member; a member removes themselves to leave. */
export async function removeMember(id: string, email: string): Promise<void> {
	const [{ arrayRemove, serverTimestamp, updateDoc }, ref] = await Promise.all([import('firebase/firestore'), _doc(id)]);

	await updateDoc(ref, { members: arrayRemove(email), updatedAt: serverTimestamp() });
}

export async function deleteOrganization(id: string): Promise<void> {
	const [{ deleteDoc }, ref] = await Promise.all([import('firebase/firestore'), _doc(id)]);

	await deleteDoc(ref);
}
