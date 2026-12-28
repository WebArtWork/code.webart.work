import { toWorker } from '../tasks/task.model';
import type { Worker } from '../tasks/worker';

/** The sizes the Firestore rules allow. */
const PATH_MAX = 500;
const TEXT_MAX = 2000;
export const REASON_MAX = 1000;

/** One problem that a review reports. */
export interface Finding {
	path: string;
	line: number | null;
	text: string;
}

/** A finding that a person marked as wrong, with the reason in their own words. */
export interface WrongFinding extends Finding {
	id: string;
	worker: Worker;
	pullUrl: string;
	reason: string;
	byUid: string;
}

const LINE = /^[\s>*_`#-]*(?:\d+[.)]\s*)?[*_`]*FINDING:?[*_`]*:?\s*`?([^|`]+?)`?\s*\|\s*(.+)$/i;

/** The problems of a review as rows, and what is left of its text. A review without such lines is only text. */
export function parseFindings(answer: string): { findings: Finding[]; rest: string } {
	const findings: Finding[] = [];
	const rest: string[] = [];

	for (const row of answer.split('\n')) {
		const [, place, text] = LINE.exec(row.trimEnd()) ?? [];

		if (!place) {
			rest.push(row);
			continue;
		}

		const [, path, line] = /^(.*?)(?::(\d+)(?:[-:]\d+)?)?$/.exec(place.trim()) ?? [];

		findings.push({ path: path ?? place, line: line ? Number(line) : null, text: text.trim() });
	}

	return { findings, rest: rest.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}

/** A finding as its mark keeps it; the review itself shows all of its text. */
export const savedFinding = ({ path, line, text }: Finding): Finding => ({ path: path.slice(0, PATH_MAX), line, text: text.slice(0, TEXT_MAX) });

/** Reads a saved finding; null when it says nothing. */
export function toWrongFinding(id: string, data: Record<string, unknown>): WrongFinding | null {
	const worker = toWorker(data['worker']);
	const text = (key: string) => (typeof data[key] === 'string' ? data[key] : '');

	return worker && text('text')
		? { id, worker, pullUrl: text('pullUrl'), path: text('path'), line: typeof data['line'] === 'number' ? data['line'] : null, text: text('text'), reason: text('reason'), byUid: text('byUid') }
		: null;
}

/** The mark on this finding of this reviewer, if a person made one. Another model of the same agent is another reviewer. */
export const markOf = (marks: readonly WrongFinding[], pullUrl: string, worker: Worker, finding: Finding): WrongFinding | undefined => {
	const { path, line, text } = savedFinding(finding);

	return marks.find((mark) => mark.pullUrl === pullUrl && mark.worker.id === worker.id && mark.worker.model === worker.model && mark.path === path && mark.line === line && mark.text === text);
};
