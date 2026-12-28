import type { Worker } from './worker';

/** The computer in a worker's id. */
const machineOf = ({ id }: Worker) => id.slice(0, id.indexOf('/'));
const sameModel = (a: Worker, b: Worker) => !!a.model && a.model.toLowerCase() === b.model.toLowerCase();

/** It did this work itself, or is the same model on the same computer under another name. */
export const didWork = (authors: readonly Worker[], worker: Worker): boolean =>
	authors.some((author) => author.id === worker.id || (machineOf(author) === machineOf(worker) && sameModel(author, worker)));

/** The model that did the work, on another device: allowed, but it tends to repeat its mistakes. */
export const sameModelElsewhere = (authors: readonly Worker[], worker: Worker): boolean =>
	!didWork(authors, worker) && authors.some((author) => sameModel(author, worker));
