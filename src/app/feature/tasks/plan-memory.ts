import { environment } from '../../../environments/environment';

/** The session that plans an issue, or one that waits for its task's text. It stays on this device: the agent that ran it is only known here. */
export interface PlanSession {
	sessionId: string;
	/** As in `Launched`. */
	place: string;
	link: string[];
	/** The message that was sent to another device, until its agent has taken it. */
	commandId?: string;
}

const KEY = `${environment.appId}.plans`;

function all(): Record<string, PlanSession> {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, PlanSession>;
	} catch {
		return {};
	}
}

/** A started task whose text has not reached its agent yet. */
export const deliveryKey = (plan: string, taskId: string) => `${plan}/${taskId}`;

export const planKey = (projectId: string, issue: string) => `${projectId}/${issue}`;

export function readPlan(key: string): PlanSession | null {
	const plan = all()[key];

	return plan && typeof plan.sessionId === 'string' && typeof plan.place === 'string' && Array.isArray(plan.link) ? plan : null;
}

export function writePlan(key: string, plan: PlanSession | null): void {
	const { [key]: _old, ...rest } = all();

	try {
		localStorage.setItem(KEY, JSON.stringify(plan ? { ...rest, [key]: plan } : rest));
	} catch {
		// Private mode: the plan can still be read from its session by hand.
	}
}
