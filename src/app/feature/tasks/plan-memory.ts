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

/** Private mode or a full storage: the plans last until the page closes. */
let unsaved: Record<string, PlanSession> | null = null;

function all(): Record<string, PlanSession> {
	if (unsaved) {
		return unsaved;
	}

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

	const plans = plan ? { ...rest, [key]: plan } : rest;

	try {
		localStorage.setItem(KEY, JSON.stringify(plans));
		unsaved = null;
	} catch {
		unsaved = plans;
	}
}
