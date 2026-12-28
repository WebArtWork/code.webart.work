import type { RelayDevice } from '../relay/relay.model';
import { parseSharedId } from '../relay/relay.shared';

/** Who did a task or wrote a review: an LLM on a device. */
export interface Worker {
	/** The computer and the agent on it, the same however the agent was reached; never an address or a token. */
	id: string;
	agent: string;
	/** The model that ran; empty when the agent did not say it. */
	model: string;
	device: string;
}

/** An agent on its computer, before it is known which way it was reached. */
export interface WorkerPlace {
	machineId: string;
	device: string;
	agent: string;
	model?: string;
}

const MAX = 200;
/** As `announce` in relay.api.ts. */
const AGENT_MAX = 80;
const cut = (text: string) => text.trim().slice(0, MAX);

/** The first name that says which model it is: some agents answer with their setting. */
export const realModel = (...names: (string | undefined)[]) => names.find((name) => name && name !== 'auto' && name !== 'default') ?? '';

export function workerOf({ machineId, device, agent, model }: WorkerPlace): Worker {
	// The relay shortens names: without the same here one agent would have two ids.
	const name = agent.trim().slice(0, AGENT_MAX).trim();

	return { id: cut(`${machineId}/${name}`).toLowerCase(), agent: name, model: cut(realModel(model)), device: cut(device) };
}

/** The place of an agent of another device, or of a model that another member shares. */
export function placeOfRemote(agent: Pick<RelayDevice, 'id' | 'name' | 'agentName' | 'machineId' | 'model'>): WorkerPlace {
	const shared = parseSharedId(agent.id);

	if (shared) {
		// The computer's document in an organization is `<owner>_<computer>`.
		const machineId = shared.documentId.slice(shared.documentId.indexOf('_') + 1);

		return { machineId, device: agent.name, agent: shared.model, model: shared.model };
	}

	return { machineId: agent.machineId || agent.id, device: agent.name, agent: agent.agentName, model: agent.model };
}

/** What this computer knows about an agent that is reached by its address. */
export interface DirectAgent {
	url: string;
	/** The name the agent gives itself. */
	name: string;
	model?: string;
	/** waw-code-device on this computer, when it runs. */
	device?: { id?: string; name: string; agents: readonly { url: string; title: string }[] } | null;
	/** For agents that are not of waw-code-device: this app as a device, or the other computer it reaches. */
	app: { id: string; name: string };
}

/** The place of an agent reached directly. It must be the one that other devices see through the relay. */
export function placeOfDirect({ url, name, model, device, app }: DirectAgent): WorkerPlace {
	const known = device?.id ? device.agents.find((agent) => agent.url === url) : undefined;

	return known && device?.id
		? { machineId: device.id, device: device.name, agent: known.title, model }
		: { machineId: app.id, device: app.name, agent: name, model };
}
