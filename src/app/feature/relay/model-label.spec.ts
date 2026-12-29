import { agentLabel, modelLabel } from './model-label';

describe('modelLabel', () => {
	it('names our Qwen models for people', () => {
		expect(modelLabel('waw-llm-qwen:3.5-4b')).toBe('Qwen 3.5 4B');
		expect(modelLabel('waw-llm-qwen:3.5-0.8b')).toBe('Qwen 3.5 0.8B');
		expect(modelLabel('waw-llm-qwen:4-35b')).toBe('Qwen 4 35B');
	});

	it('keeps other names', () => {
		expect(modelLabel('gpt-6.3-astra')).toBe('gpt-6.3-astra');
	});

	it('is empty when the agent does not say', () => {
		expect([undefined, '', 'default', 'auto'].map((model) => modelLabel(model))).toEqual(['', '', '', '']);
	});
});

describe('agentLabel', () => {
	it('puts the model after the agent', () => {
		expect(agentLabel('wawCode', 'waw-llm-qwen:3.5-4b')).toBe('wawCode, Qwen 3.5 4B');
	});

	it('shows only the agent when its model is unknown', () => {
		expect(agentLabel('Claude: Main', 'default')).toBe('Claude: Main');
		expect(agentLabel('Claude: Main')).toBe('Claude: Main');
	});

	it('shows a shared model once', () => {
		expect(agentLabel('waw-llm-qwen:3.5-4b')).toBe('Qwen 3.5 4B');
		expect(agentLabel('waw-llm-qwen:3.5-4b', 'waw-llm-qwen:3.5-4b')).toBe('Qwen 3.5 4B');
	});

	it('is empty without an agent', () => {
		expect(agentLabel('')).toBe('');
	});
});
