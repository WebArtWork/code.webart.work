import type { CollectionReference, DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { environment } from '../../../environments/environment';
import { getDb } from '../auth/firebase';
import {
	cleanName,
	expireAt,
	idParts,
	newId,
	parseCommand,
	type LogEntry,
	type RelayCommand,
	type RelayDevice,
	type RelaySessionInfo,
} from './relay.model';
import { parseSharedId } from './relay.shared';
import { DeviceRemoved, type RelayStore } from './relay.store';

/** Most sessions and log entries a screen reads at once. */
const SESSIONS = 50;
const LOG = 3000;
/** A batch holds at most 500 writes. */
const BATCH = 400;

/** Drops the keys whose value is undefined, which Firestore refuses. */
const defined = <T extends Record<string, unknown>>(data: T): T =>
	Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)) as T;

const millis = (value: unknown): number =>
	value && typeof (value as { toMillis?: unknown }).toMillis === 'function'
		? (value as { toMillis: () => number }).toMillis()
		: 0;

const text = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);

function toDevice(item: QueryDocumentSnapshot<DocumentData>): RelayDevice {
	// A write still on its way has no server time yet: use this clock's estimate.
	const data = item.data({ serverTimestamps: 'estimate' });

	return {
		id: item.id,
		name: cleanName(text(data['name'], 'Device')),
		platform: text(data['platform']),
		agentName: text(data['agentName']),
		allowRemoteApprovals: data['allowRemoteApprovals'] === true,
		lastSeen: millis(data['lastSeen']),
		...(typeof data['machineId'] === 'string' ? { machineId: data['machineId'] } : {}),
		...(typeof data['model'] === 'string' ? { model: data['model'] } : {}),
		...(typeof data['usage'] === 'string' ? { usage: data['usage'] } : {}),
		...(typeof data['maxPrompt'] === 'number' ? { maxPrompt: data['maxPrompt'] } : {}),
	};
}

/** The account's own devices, and through the same store the models other members share with an organization. */
export function firestoreRelayStore(uid: string): RelayStore {
	const own = accountStore(uid);
	const shared = sharedStore(uid);
	const at = (deviceId: string) => (parseSharedId(deviceId) ? shared : own);

	return {
		...own,
		sendCommand: (deviceId, command) => at(deviceId).sendCommand(deviceId, command),
		watchCommand: (deviceId, ...rest) => at(deviceId).watchCommand(deviceId, ...rest),
		watchSessions: (deviceId, ...rest) => at(deviceId).watchSessions(deviceId, ...rest),
		watchLog: (deviceId, ...rest) => at(deviceId).watchLog(deviceId, ...rest),
	};
}

/** Where a member finds a shared computer: agentApps/{app}/orgs/{orgId}/devices/{id}. Their own writes carry their uid. */
function sharedStore(uid: string): Pick<RelayStore, 'sendCommand' | 'watchCommand' | 'watchSessions' | 'watchLog'> {
	return memberStore(uid, async (deviceId, ...path) => {
		const [{ collection }, db] = await Promise.all([import('firebase/firestore'), getDb()]);
		const { orgId, documentId } = parseSharedId(deviceId)!;

		return collection(db, 'agentApps', environment.appId, 'orgs', orgId, 'devices', documentId, ...(path as [string]));
	});
}

type Under = (deviceId: string, ...path: string[]) => Promise<CollectionReference<DocumentData>>;

/** Everything of one account lives under the account's own document. */
function accountStore(uid: string): RelayStore {
	const modules = () => Promise.all([import('firebase/firestore'), getDb()]);
	const devices = async () => {
		const [{ collection }, db] = await modules();

		return collection(db, 'agentApps', environment.appId, 'users', uid, 'devices');
	};
	const under: Under = async (deviceId, ...path) => {
		const [{ collection }, db] = await modules();

		return collection(db, 'agentApps', environment.appId, 'users', uid, 'devices', deviceId, ...(path as [string]));
	};

	/** Devices this store has listed: a later heartbeat only updates them. */
	const listed = new Set<string>();

	return {
		...memberStore('', under),

		async announce(device) {
			const [{ doc, serverTimestamp, setDoc, updateDoc }, list] = await Promise.all([import('firebase/firestore'), devices()]);
			const target = doc(list, device.id);
			const data = {
				name: cleanName(device.name),
				platform: device.platform.slice(0, 40),
				agentName: device.agentName.slice(0, 80),
				allowRemoteApprovals: device.allowRemoteApprovals,
				lastSeen: serverTimestamp(),
				...(device.maxPrompt ? { maxPrompt: device.maxPrompt } : {}),
				...(device.machineId ? { machineId: device.machineId } : {}),
				...(device.model ? { model: device.model.slice(0, 200) } : {}),
			};

			if (!listed.has(device.id)) {
				await setDoc(target, data);
				listed.add(device.id);
				return;
			}

			try {
				await updateDoc(target, data);
			} catch (error) {
				// An update of a missing document fails: that is how a removal elsewhere is noticed.
				throw (error as { code?: string }).code === 'not-found' ? new DeviceRemoved() : error;
			}
		},

		async removeDevice(deviceId) {
			const [{ deleteDoc, doc }, list] = await Promise.all([import('firebase/firestore'), devices()]);

			listed.delete(deviceId);
			await deleteDoc(doc(list, deviceId));
		},

		async watchDevices(onChange, onError) {
			const [{ onSnapshot }, list] = await Promise.all([import('firebase/firestore'), devices()]);

			return onSnapshot(list, (snapshot) => onChange(snapshot.docs.map(toDevice)), onError);
		},

		async watchCommands(deviceId, onChange, onError) {
			const [{ onSnapshot, query, where }, list] = await Promise.all([
				import('firebase/firestore'),
				under(deviceId, 'commands'),
			]);

			return onSnapshot(
				query(list, where('status', 'in', ['pending', 'running'])),
				(snapshot) => {
					const commands: RelayCommand[] = [];
					const invalid: string[] = [];

					for (const item of snapshot.docs) {
						const command = parseCommand(item.id, item.data());

						if (command) {
							commands.push(command);
						} else {
							invalid.push(item.id);
						}
					}

					onChange(commands, invalid);
				},
				onError,
			);
		},

		async updateCommand(deviceId, id, patch) {
			const [{ doc, updateDoc }, list] = await Promise.all([import('firebase/firestore'), under(deviceId, 'commands')]);

			await updateDoc(doc(list, id), defined({ ...patch }));
		},

		async upsertSession(deviceId, info) {
			const [{ doc, serverTimestamp, setDoc }, list] = await Promise.all([import('firebase/firestore'), under(deviceId, 'sessions')]);

			await setDoc(
				doc(list, info.id),
				defined({ title: info.title?.slice(0, 120), updatedAt: serverTimestamp(), expireAt: expireAt() }),
				{ merge: true },
			);
		},

		async appendLog(deviceId, sessionId, entries) {
			const [{ doc, writeBatch }, list, db] = await Promise.all([
				import('firebase/firestore'),
				under(deviceId, 'sessions', sessionId, 'log'),
				getDb(),
			]);

			for (let start = 0; start < entries.length; start += BATCH) {
				const batch = writeBatch(db);

				for (const entry of entries.slice(start, start + BATCH)) {
					batch.set(doc(list, `e${entry.n}`), defined({ ...entry, expireAt: expireAt() }));
				}

				await batch.commit();
			}
		},

	};
}

/** The model of a shared computer that a new session works with. */
const modelOf = (deviceId: string, type: string) => (type === 'createSession' ? { model: parseSharedId(deviceId)?.model } : {});

/** The side that asks. `uid` is set for the models other members share, where every document says whose it is. */
function memberStore(uid: string, under: Under): Pick<RelayStore, 'sendCommand' | 'watchCommand' | 'watchSessions' | 'watchLog'> {
	return {
		async sendCommand(deviceId, command) {
			const [{ doc, serverTimestamp, setDoc }, list] = await Promise.all([
				import('firebase/firestore'),
				under(deviceId, 'commands'),
			]);
			const id = newId('c');

			await setDoc(
				doc(list, id),
				defined({ ...command, ...(uid ? { uid, ...modelOf(deviceId, command.type) } : {}), status: 'pending', createdAt: serverTimestamp(), expireAt: expireAt() }),
			);

			return id;
		},

		async watchCommand(deviceId, id, onChange, onError) {
			const [{ doc, onSnapshot }, list] = await Promise.all([import('firebase/firestore'), under(deviceId, 'commands')]);

			return onSnapshot(
				doc(list, id),
				(snapshot) => onChange(snapshot.exists() ? parseCommand(snapshot.id, snapshot.data()) : null),
				onError,
			);
		},

		async watchSessions(deviceId, onChange, onError, ids) {
			const [{ documentId, limit, onSnapshot, orderBy, query, where }, list] = await Promise.all([
				import('firebase/firestore'),
				under(deviceId, 'sessions'),
			]);
			const read = (item: QueryDocumentSnapshot<DocumentData>): RelaySessionInfo => ({
				id: item.id,
				title: text(item.data()['title']),
				updatedAt: millis(item.data({ serverTimestamps: 'estimate' })['updatedAt']),
			});

			// The rules let a member ask only for their own sessions. The newest are picked here, because an ordered query
			// needs an index; a member has only the sessions of the last days.
			if (!ids && uid) {
				return onSnapshot(
					query(list, where('uid', '==', uid)),
					(snapshot) => onChange(snapshot.docs.map(read).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, SESSIONS)),
					onError,
				);
			}

			if (!ids) {
				return onSnapshot(query(list, orderBy('updatedAt', 'desc'), limit(SESSIONS)), (snapshot) => onChange(snapshot.docs.map(read)), onError);
			}

			const parts = idParts(ids);
			const found = parts.map((): RelaySessionInfo[] | null => null);
			const stops = parts.map((part, index) =>
				onSnapshot(
					query(list, where(documentId(), 'in', part), ...(uid ? [where('uid', '==', uid)] : [])),
					(snapshot) => {
						found[index] = snapshot.docs.map(read);

						if (found.every((one) => one !== null)) {
							onChange(found.flat() as RelaySessionInfo[]);
						}
					},
					onError,
				),
			);

			return () => stops.forEach((stop) => stop());
		},

		async watchLog(deviceId, sessionId, onChange, onError) {
			const [{ limit, onSnapshot, orderBy, query }, list] = await Promise.all([
				import('firebase/firestore'),
				under(deviceId, 'sessions', sessionId, 'log'),
			]);

			return onSnapshot(
				query(list, orderBy('n'), limit(LOG)),
				(snapshot) =>
					onChange(
						snapshot.docs.map((item): LogEntry => {
							const data = item.data();

							return {
								id: item.id,
								n: typeof data['n'] === 'number' ? data['n'] : 0,
								kind: data['kind'] === 'user' ? 'user' : 'event',
								...(typeof data['type'] === 'string' ? { type: data['type'] } : {}),
								...(typeof data['text'] === 'string' ? { text: data['text'] } : {}),
								...(typeof data['json'] === 'string' ? { json: data['json'] } : {}),
							};
						}),
					),
				onError,
			);
		},
	};
}
