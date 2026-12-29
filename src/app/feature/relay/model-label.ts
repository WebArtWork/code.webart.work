/** What an agent says when it does not tell which model it uses. */
const UNKNOWN = ['', 'default', 'auto'];

/** A model for people: "waw-llm-qwen:3.5-4b" is "Qwen 3.5 4B"; empty when the agent does not say which one it is. */
export function modelLabel(model = ''): string {
	const name = model.trim();
	const qwen = /^waw-llm-qwen:([\d.]+)-([\d.]+b)$/i.exec(name);

	if (qwen) {
		return `Qwen ${qwen[1]} ${qwen[2].toUpperCase()}`;
	}

	return UNKNOWN.includes(name.toLowerCase()) ? '' : name;
}

/** An agent with its model: "wawCode, Qwen 3.5 4B". A shared model is named after itself, so it shows once. */
export function agentLabel(agentName: string, model?: string): string {
	return [...new Set([modelLabel(agentName) || agentName, modelLabel(model)])].filter(Boolean).join(', ');
}
