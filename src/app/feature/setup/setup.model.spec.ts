import type { OllamaState, RecommendedModel } from '@wawjs/ai-host';
import { chooseModel, planSetup, setupEnv, SETUP_AGENT } from './setup.model';

const model = (name: string, downloaded = false, sizeBytes = 3_000_000_000): RecommendedModel => ({
	name,
	sizeBytes,
	runsOn: 'cpu',
	reason: '',
	downloaded,
});

const ollama = (rest: Partial<OllamaState> = {}): OllamaState => ({
	installed: true,
	running: true,
	host: 'http://127.0.0.1:11434',
	installCommand: '',
	models: [],
	recommended: [model('qwen3:8b')],
	...rest,
});

describe('first-run setup plan', () => {
	it('installs everything on a clean computer', () => {
		const plan = planSetup([], ollama({ installed: false, running: false }));

		expect(plan).toMatchObject({ installAgent: true, installOllama: true, startOllama: false, downloadModel: true });
		expect(plan.model?.name).toBe('qwen3:8b');
		expect(plan.downloadBytes).toBe(3_000_000_000);
		expect(plan.ready).toBe(false);
	});

	it('starts Ollama when it is installed but not running', () => {
		expect(planSetup([], ollama({ running: false }))).toMatchObject({ installOllama: false, startOllama: true });
	});

	it('does not download a model that is already here, and prefers it', () => {
		const plan = planSetup(
			[],
			ollama({ recommended: [model('big:70b'), model('small:4b', true)] }),
		);

		expect(plan.model?.name).toBe('small:4b');
		expect(plan.downloadModel).toBe(false);
		expect(plan.downloadBytes).toBe(0);
	});

	it('is ready when the agent, Ollama and a model are all here', () => {
		const plan = planSetup([{ name: SETUP_AGENT }], ollama({ recommended: [model('qwen3:8b', true)] }));

		expect(plan.ready).toBe(true);
	});

	it('plans an install while Ollama is still being read', () => {
		expect(planSetup([], null)).toMatchObject({ installAgent: true, installOllama: true, model: null, ready: false });
	});

	it('has no model when the computer fits none, and is never ready', () => {
		const plan = planSetup([{ name: SETUP_AGENT }], ollama({ recommended: [] }));

		expect(plan.model).toBeNull();
		expect(plan.ready).toBe(false);
	});

	it('makes wawCode use Ollama on this computer', () => {
		expect(setupEnv(model('qwen3:8b'))).toEqual({
			set: { WAW_CODE_PROVIDER: 'ollama', WAW_CODE_MODEL: 'qwen3:8b' },
			unset: ['OLLAMA_HOST'],
		});
		expect(setupEnv(null).set).toEqual({ WAW_CODE_PROVIDER: 'ollama' });
	});

	it('uses a model that is already on the computer instead of downloading one', () => {
		const state = ollama({ models: [{ id: 'qwen3.5:4b', sizeBytes: 3_300_000_000 }] });
		const plan = planSetup([{ name: SETUP_AGENT }], state);

		expect(plan.model).toEqual({ name: 'qwen3.5:4b', sizeBytes: 3_300_000_000, downloaded: true });
		expect(plan.downloadModel).toBe(false);
		expect(plan.downloadBytes).toBe(0);
		expect(plan.ready).toBe(true);
	});

	it('takes the biggest chat model that is here and skips embedding models', () => {
		const state = ollama({
			models: [
				{ id: 'nomic-embed-text', sizeBytes: 270_000_000 },
				{ id: 'small:1b', sizeBytes: 1_000_000_000 },
				{ id: 'bigger:8b', sizeBytes: 5_000_000_000 },
			],
		});

		expect(chooseModel(state)?.name).toBe('bigger:8b');
		expect(chooseModel(ollama({ models: [{ id: 'nomic-embed-text', sizeBytes: 1 }] }))?.downloaded).toBe(false);
	});

	it('prefers a recommended model that is here over another local model', () => {
		const state = ollama({
			models: [{ id: 'other:70b', sizeBytes: 40_000_000_000 }],
			recommended: [model('qwen3:8b'), model('qwen3:4b', true)],
		});

		expect(chooseModel(state)?.name).toBe('qwen3:4b');
	});

	it('picks nothing while Ollama is unread', () => {
		expect(chooseModel(null)).toBeNull();
	});
});
