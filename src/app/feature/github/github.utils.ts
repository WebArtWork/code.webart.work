/** How many repositories the search shows; the box narrows them down. */
export const REPOSITORY_LIMIT = 20;
/** GitHub refuses a longer search query. */
const QUERY_MAX = 256;
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

/** An organization or profile name, also from its address. Empty when it cannot be one. */
export function parseAccount(text: string): string {
	const name = text
		.trim()
		.replace(/^(https?:\/\/)?(www\.)?github\.com\/(orgs\/)?/i, '')
		.replace(/[?#].*$/, '')
		.replace(/^@/, '')
		.replace(/\/+$/, '');

	return NAME.test(name) ? name : '';
}

/** "owner/name" from a link (https or ssh) or from "owner/name" itself. Empty when it is neither. */
export function parseRepository(text: string): string {
	const path = text
		.trim()
		.replace(/^(?:(?:https?|ssh):\/\/)?(?:git@)?(?:www\.)?github\.com[/:]/i, '')
		.replace(/[?#].*$/, '')
		.replace(/\/+$/, '')
		.replace(/\.git$/i, '');

	return REPOSITORY.test(path) ? path : '';
}

/** Those of `wanted` that are not in `list`, each once. GitHub does not tell upper and lower case apart. */
export function missingRepositories(list: readonly string[], wanted: readonly string[]): string[] {
	const known = new Set(list.map((item) => item.toLowerCase()));

	return wanted.filter((item) => !known.has(item.toLowerCase()) && known.add(item.toLowerCase()));
}

/**
 * The searches that cover all the accounts. Repeated `user:` qualifiers are read as "any of them" and
 * work for organizations too, so one request usually does; a long list is split to fit the limit.
 */
export function searchQueries(accounts: readonly string[], text: string): string[] {
	const words = text.trim().slice(0, 100);
	const base = words ? `${words} in:name fork:true` : 'fork:true';
	const queries: string[] = [];
	let query = base;

	for (const account of accounts) {
		const next = `${query} user:${account}`;

		if (next.length > QUERY_MAX && query !== base) {
			queries.push(query);
			query = `${base} user:${account}`;
		} else {
			query = next;
		}
	}

	return query === base ? queries : [...queries, query];
}
