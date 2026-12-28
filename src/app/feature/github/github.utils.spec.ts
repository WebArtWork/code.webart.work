import { describe, expect, it } from 'vitest';
import { missingRepositories, parseAccount, parseRepository, searchQueries } from './github.utils';

describe('github', () => {
	it('reads an account name or its address', () => {
		expect(parseAccount(' https://github.com/WebArtWork/ ')).toBe('WebArtWork');
		expect(parseAccount('@IT-Kamianets')).toBe('IT-Kamianets');
		expect(parseAccount('two words')).toBe('');
		expect(parseAccount('owner/repo')).toBe('');
	});

	it('finds the repositories a list misses, however they are written', () => {
		expect(missingRepositories(['Owner/One'], ['owner/one', 'o/two', 'O/Two', 'o/three'])).toEqual(['o/two', 'o/three']);
		expect(missingRepositories([], [])).toEqual([]);
	});

	it('reads every way of writing one account', () => {
		for (const text of ['https://github.com/WebArtWork', 'WebArtWork', 'webartwork', 'github.com/orgs/webartwork?tab=repositories']) {
			expect(parseAccount(text).toLowerCase()).toBe('webartwork');
		}
	});

	it('reads a repository from a link', () => {
		expect(parseRepository('https://github.com/WebArtWork/waw.git')).toBe('WebArtWork/waw');
		expect(parseRepository('git@github.com:WebArtWork/code.webart.work.git')).toBe('WebArtWork/code.webart.work');
		expect(parseRepository('WebArtWork/waw')).toBe('WebArtWork/waw');
		expect(parseRepository('https://github.com/WebArtWork/waw/tree/master')).toBe('');
		expect(parseRepository('https://gitlab.com/a/b')).toBe('');
	});

	it('searches all accounts at once and splits a long list', () => {
		expect(searchQueries(['a', 'b'], '')).toEqual(['fork:true user:a user:b']);
		expect(searchQueries(['a'], 'web')).toEqual(['web in:name fork:true user:a']);
		expect(searchQueries([], 'web')).toEqual([]);

		const many = Array.from({ length: 30 }, (_, i) => `organization-${i}`);
		const queries = searchQueries(many, '');

		expect(queries.length).toBeGreaterThan(1);
		expect(queries.every((query) => query.length <= 256)).toBe(true);
		expect(queries.join(' ').match(/user:/g)).toHaveLength(30);
	});
});
