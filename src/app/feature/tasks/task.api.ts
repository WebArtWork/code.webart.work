import { environment } from '../../../environments/environment';
import { getDb } from '../auth/firebase';
import type { ProjectOwner } from '../projects/account-projects.api';
import { toTask, toWorker, type AgentTask, type TaskDraft } from './task.model';
import type { Worker } from './worker';

const _modules = () => Promise.all([import('firebase/firestore'), getDb()]);

const _issues = async (owner: ProjectOwner, projectId: string) => {
	const [{ collection }, db] = await _modules();
	const [group, id] = 'orgId' in owner ? ['orgs', owner.orgId] : ['users', owner.uid];

	return collection(db, 'agentApps', environment.appId, group, id, 'projects', projectId, 'issues');
};

const _tasks = async (owner: ProjectOwner, projectId: string, issue: string) => {
	const [[{ collection }], issues] = await Promise.all([_modules(), _issues(owner, projectId)]);

	return collection(issues, issue, 'tasks');
};

/** Listens to the tasks of an issue, in their order. Returns the function that stops listening. */
export async function watchTasks(
	owner: ProjectOwner,
	projectId: string,
	issue: string,
	onChange: (tasks: AgentTask[]) => void,
	onError: (error: unknown) => void,
): Promise<() => void> {
	const [[{ onSnapshot }], tasks] = await Promise.all([_modules(), _tasks(owner, projectId, issue)]);

	return onSnapshot(
		tasks,
		(snapshot) =>
			onChange(
				snapshot.docs
					.map((item) => toTask(item.id, item.data()))
					.filter((task) => task !== null)
					.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
			),
		onError,
	);
}

/**
 * Saves new tasks together. With `newIssue` the issue gets its own document too, unless somebody made one meanwhile:
 * the tasks of a pull request are looked for in the issues that have one.
 */
export async function addTasks(owner: ProjectOwner, projectId: string, issue: string, drafts: readonly TaskDraft[], firstOrder: number, newIssue: boolean): Promise<void> {
	const [[{ doc, runTransaction, serverTimestamp }, db], issues, tasks] = await Promise.all([_modules(), _issues(owner, projectId), _tasks(owner, projectId, issue)]);

	await runTransaction(db, async (transaction) => {
		if (newIssue && !(await transaction.get(doc(issues, issue))).exists()) {
			transaction.set(doc(issues, issue), { state: 'ready', updatedAt: serverTimestamp() });
		}

		drafts.forEach((draft, index) =>
			transaction.set(doc(tasks), { ...draft, order: firstOrder + index, state: 'open', worker: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }),
		);
	});
}

export async function updateTask(owner: ProjectOwner, projectId: string, issue: string, id: string, change: Partial<Pick<AgentTask, 'state' | 'worker' | 'sessionId' | 'pullUrl'>>): Promise<void> {
	const [[{ doc, serverTimestamp, updateDoc }], tasks] = await Promise.all([_modules(), _tasks(owner, projectId, issue)]);

	await updateDoc(doc(tasks, id), { ...change, updatedAt: serverTimestamp() });
}

export async function deleteTask(owner: ProjectOwner, projectId: string, issue: string, id: string): Promise<void> {
	const [[{ deleteDoc, doc }], tasks] = await Promise.all([_modules(), _tasks(owner, projectId, issue)]);

	await deleteDoc(doc(tasks, id));
}

/** Everybody who did a task of this pull request. There is no list by pull request, so each issue is asked. */
export async function pullRequestWorkers(owner: ProjectOwner, projectId: string, pullUrl: string): Promise<Worker[]> {
	const [[{ collection, getDocs, query, where }], issues] = await Promise.all([_modules(), _issues(owner, projectId)]);
	const found = await Promise.all((await getDocs(issues)).docs.map((issue) => getDocs(query(collection(issue.ref, 'tasks'), where('pullUrl', '==', pullUrl)))));

	return found.flatMap((tasks) => tasks.docs.map((task) => toWorker(task.data()['worker']))).filter((worker) => worker !== null);
}
