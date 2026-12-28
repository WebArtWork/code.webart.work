import { environment } from '../../../environments/environment';
import { getDb } from '../auth/firebase';
import { toOrganization, toOrganizationDevice, type Organization, type OrganizationDevice } from './organizations.utils';

/** Organizations are shared by their members, so they are not under one account's document. */
const _collection = async () => {
	const [{ collection }, db] = await Promise.all([import('firebase/firestore'), getDb()]);

	return collection(db, 'agentApps', environment.appId, 'orgs');
};

const _doc = async (id: string) => {
	const [{ doc }, collection] = await Promise.all([import('firebase/firestore'), _collection()]);

	return doc(collection, id);
};

const _devices = async (orgId: string) => {
	const [{ collection }, ref] = await Promise.all([import('firebase/firestore'), _doc(orgId)]);

	return collection(ref, 'devices');
};

export async function watchDevices(
	orgId: string,
	onChange: (devices: OrganizationDevice[]) => void,
	onError: (error: unknown) => void,
): Promise<() => void> {
	const [{ onSnapshot }, collection] = await Promise.all([import('firebase/firestore'), _devices(orgId)]);

	return onSnapshot(
		collection,
		(snapshot) =>
			onChange(
				snapshot.docs
					.map((item) => toOrganizationDevice(item.id, item.data({ serverTimestamps: 'estimate' })))
					.filter((item): item is OrganizationDevice => item !== null)
					.sort((a, b) => a.name.localeCompare(b.name)),
			),
		onError,
	);
}

export async function shareDevice(orgId: string, device: Omit<OrganizationDevice, 'lastSeen'>): Promise<void> {
	const [{ doc, serverTimestamp, setDoc }, collection] = await Promise.all([import('firebase/firestore'), _devices(orgId)]);
	const { id, ...data } = device;

	await setDoc(doc(collection, id), { ...data, sharedAt: serverTimestamp(), updatedAt: serverTimestamp() });
}

export async function unshareDevice(orgId: string, id: string): Promise<void> {
	const [{ deleteDoc, doc }, collection] = await Promise.all([import('firebase/firestore'), _devices(orgId)]);

	await deleteDoc(doc(collection, id));
}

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

export async function createOrganization(uid: string, email: string, name: string): Promise<string> {
	const [{ addDoc, serverTimestamp }, collection] = await Promise.all([import('firebase/firestore'), _collection()]);

	const added = await addDoc(collection, {
		name,
		ownerUid: uid,
		ownerEmail: email,
		members: [email],
		createdAt: serverTimestamp(),
		updatedAt: serverTimestamp(),
	});

	return added.id;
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
