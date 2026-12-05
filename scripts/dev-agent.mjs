// A development agent: a real @wawjs/ai-core agent (ai-api-schema 0.2, with projects and sessions)
// whose model is a script, so the app can be tried without a model, a key or Ollama. Sessions and
// projects live in memory and are gone when it stops. Never ship it or point users at it.
//
//   npm run dev-agent      http://127.0.0.1:53012, token dev-token, allowed from http://localhost:4200
//
// Every message gets a reply that reads the time (a read tool, runs freely). A message containing
// "note" asks to write a note (a write tool, waits for Approve); one containing "fail" makes it fail.
import { createAgent, defineProvider, defineTool } from '@wawjs/ai-core';

const PORT = Number(process.env.DEV_AGENT_PORT ?? 53012);
const TOKEN = process.env.DEV_AGENT_TOKEN ?? 'dev-token';
const ORIGINS = (process.env.DEV_AGENT_CORS ?? 'http://localhost:4200').split(',');

const notes = [];

const tools = [
	defineTool({
		name: 'demo.time',
		description: 'Tells the current time on the agent computer.',
		input: { type: 'object', properties: {}, additionalProperties: false },
		access: ['read'],
		run: () => new Date().toISOString(),
	}),
	defineTool({
		name: 'demo.note',
		description: 'Writes a note on the agent computer.',
		input: {
			type: 'object',
			properties: { text: { type: 'string' } },
			required: ['text'],
			additionalProperties: false,
		},
		access: ['write'],
		summary: (input) => `Write the note "${input.text}"`,
		run: (input) => {
			if (/fail/i.test(input.text))
				return { output: 'The disk is full (a scripted failure).', isError: true };
			notes.push(input.text);
			return `Saved. ${notes.length} note(s) so far.`;
		},
	}),
];

const textOf = (message) =>
	message.content
		.filter((part) => part.type === 'text')
		.map((part) => part.text)
		.join(' ');

const say = (text) => text.match(/.{1,12}/gs).map((delta) => ({ type: 'text', delta }));

/** Answers from the last message: call a tool for a user message, then reply to its result. */
const provider = defineProvider({
	name: 'scripted',
	model: 'dev-script',
	async *chat(request) {
		const last = request.messages.at(-1);
		let chunks;

		if (last?.role === 'tool') {
			const result = last.content.find((part) => part.type === 'tool_result');
			chunks = say(
				result?.isError
					? `The tool failed: ${result.output}`
					: `Done. The tool answered: ${result?.output ?? ''}`,
			);
		} else {
			const text = last ? textOf(last) : '';
			chunks = /note|fail/i.test(text)
				? [
						{
							type: 'tool_call',
							callId: `c_${Date.now()}`,
							tool: 'demo.note',
							input: { text },
						},
					]
				: [{ type: 'tool_call', callId: `c_${Date.now()}`, tool: 'demo.time', input: {} }];
		}

		for (const chunk of chunks) {
			if (request.signal?.aborted) return;
			await new Promise((resolve) => setTimeout(resolve, 40));
			yield chunk;
		}
	},
});

const agent = createAgent({
	name: 'dev-agent',
	version: '0.0.0',
	description: 'A scripted agent for developing the app. No model behind it.',
	provider,
	tools,
});
const server = await agent.serve({ port: PORT, token: TOKEN, corsOrigins: ORIGINS });

console.log(
	`dev-agent: ${server.url}  token: ${server.token}  allowed from: ${ORIGINS.join(', ')}`,
);
