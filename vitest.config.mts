import { defineConfig } from 'vitest/config';

// Unit tests of the framework-free code in feature/ and the translations.
export default defineConfig({
	test: {
		globals: true,
		environment: 'node',
		include: ['src/**/*.spec.ts'],
	},
});
