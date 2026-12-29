import { isPlatformBrowser } from '@angular/common';
import { computed, inject, PLATFORM_ID, Service, signal } from '@angular/core';
import { AgentClient } from '@wawjs/ai-client';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { environment } from '../../../environments/environment';
import { agentError } from '../../shared/agent-error/agent-error';
import { ChoiceService } from '../choice/choice.service';
import { ProjectAgentsService, REVIEWER } from '../choice/project-agents.service';
import { pullRequestChanges, type PullRequest } from '../github/github.api';
import type { ProjectOwner } from '../projects/account-projects.api';
import { MAX_SHARED_PROMPT, parseSharedId } from '../relay/relay.shared';
import { RelayRemoteService } from '../relay/relay.remote.service';
import { StartService } from '../start/start.service';
import { didWork } from '../tasks/authors';
import { realModel, type Worker } from '../tasks/worker';
import { WorkerService } from '../tasks/worker.service';
import { runRelayReview } from './relay-review';
import { agentLabel } from '../relay/model-label';
import { reviewPrompt, reviewSessions, reviewVerdict, runReview, type Review } from './review.model';

/** A shared computer answers one person at a time, and often without a graphics card. */
const SHARED_TIMEOUT_MS = 45 * 60_000;

/** Nothing is connected and nothing was chosen. */
export const NO_REVIEWER = 'Add a device to run a review.';
const GONE = 'The chosen agent does not run. Start it, or choose another agent.';
const OFFLINE = 'The device chosen for reviews is offline.';
const ELSEWHERE = 'The chosen agent belongs to another organization. Choose another one.';
const AUTHOR = 'The chosen agent did this work, so it cannot review it. Choose another one.';
const UNCHECKED = 'Could not check who did this work, so the review did not start. Try again.';

/** Where one review runs: a new session, then the one turn in it. */
interface Reviewer {
	worker: Worker;
	/** Set for another member's computer. */
	by?: string;
	createSession(title: string): Promise<string>;
	run(sessionId: string, prompt: string): Promise<string>;
}

/**
 * Code reviews of pull requests. Each is a session on the chosen linked device or the connected agent,
 * kept out of the session lists; its status and answer are remembered on this device.
 */
@Service()
export class ReviewService {
	private readonly _agent = inject(AiAgentStore);
	private readonly _choice = inject(ChoiceService);
	private readonly _agents = inject(ProjectAgentsService);
	private readonly _start = inject(StartService);
	private readonly _remote = inject(RelayRemoteService);
	private readonly _workers = inject(WorkerService);
	private readonly _isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
	private readonly _key = `${environment.appId}.reviews`;
	/** By the pull request's address. */
	private readonly _reviews = signal<Record<string, Review>>(this._read());

	/** Pull requests whose review is waiting for the device to connect. */
	private readonly _starting = new Set<string>();

	/** The review sessions, for the session lists to leave out. */
	readonly sessionIds = computed(() => new Set(Object.values(this._reviews()).flatMap(reviewSessions)));

	review(url: string): Review | undefined {
		return this._reviews()[url];
	}

	/**
	 * Reviews the pull request. Gives the reason, as text for the person, when it did not start: also when the chosen
	 * agent is one of the authors, however it was chosen. Another one never takes its place.
	 */
	async start(pull: PullRequest, authors: () => Promise<Worker[]>, project: ProjectOwner | null): Promise<string> {
		if (this._starting.has(pull.url) || this.review(pull.url)?.status === 'reviewing') {
			return '';
		}

		const deviceId = this._agents.remote(REVIEWER);
		const shared = parseSharedId(deviceId);

		// The choice for reviews is one for all projects: an organization's code must not go to another organization.
		if (shared && project && 'orgId' in project && project.orgId !== shared.orgId) {
			return ELSEWHERE;
		}

		this._starting.add(pull.url);

		let reviewer: Reviewer | string;

		try {
			reviewer = await (deviceId ? this._onDevice(deviceId) : this._onAgent());

			if (typeof reviewer !== 'string') {
				const known = await authors().catch((error) => void console.error(error));

				if (!known || didWork(known, reviewer.worker)) {
					return known ? AUTHOR : UNCHECKED;
				}
			}
		} catch (error) {
			console.error(error);
			return agentError(error);
		} finally {
			this._starting.delete(pull.url);
		}

		if (typeof reviewer === 'string') {
			return reviewer;
		}

		const { worker, by } = reviewer;

		const earlier = reviewSessions(this.review(pull.url));
		const review: Review = { status: 'reviewing', text: '', sessionId: '', headSha: pull.headSha, earlier, worker, ...(by ? { by } : {}) };

		this._set(pull.url, review);
		void (async () => {
			try {
				const { diff, headSha } = await pullRequestChanges(pull.repository, pull.number);

				// The review belongs to the commit it reads, which may be newer than the list's.
				review.headSha = headSha;
				const sessionId = await reviewer.createSession(`Review ${pull.repository}#${pull.number}`);

				this._set(pull.url, { ...review, sessionId });

				const answer = await reviewer.run(sessionId, reviewPrompt(pull.title, diff));

				this._set(pull.url, { ...review, sessionId, ...reviewVerdict(answer) });
			} catch (error) {
				this._set(pull.url, {
					...review,
					sessionId: this.review(pull.url)?.sessionId ?? '',
					status: 'failed',
					text: deviceId && error instanceof Error ? error.message : agentError(error),
				});
			}
		})();

		return '';
	}

	/** A linked device chosen for reviews. It is never swapped for another one by itself. */
	private async _onDevice(deviceId: string): Promise<Reviewer | string> {
		await this._remote.ready(deviceId);

		const agent = this._remote.agent(deviceId);
		const worker = this._workers.remote(deviceId);
		const shared = !!parseSharedId(deviceId);

		if (!agent?.online || !worker) {
			return OFFLINE;
		}

		return {
			worker,
			...(shared ? { by: `${agentLabel(agent.agentName)}, ${agent.name}` } : {}),
			createSession: () => this._remote.createSession(deviceId),
			run: (sessionId, prompt) => {
				// A device that says no limit cannot take a diff, nor be refused an approval from here.
				if (shared && prompt.length > MAX_SHARED_PROMPT) {
					return Promise.reject(new Error('This pull request is too large for a shared model.'));
				}

				if (prompt.length > (agent.maxPrompt ?? 0)) {
					return Promise.reject(new Error('Update waw-code-device on that device to run reviews there.'));
				}

				return runRelayReview(this._remote.store(), deviceId, sessionId, prompt, shared ? SHARED_TIMEOUT_MS : undefined);
			},
		};
	}

	/** An agent this device reaches directly. */
	private async _onAgent(): Promise<Reviewer | string> {
		const chosen = await this._agents.find(REVIEWER);

		if (!chosen && this._agents.chosen(REVIEWER)) {
			return GONE;
		}

		// Another agent than the connected one reviews without a switch, on its own default model.
		const other = chosen && chosen.url !== this._agent.connection()?.url ? new AgentClient(chosen) : null;
		const client = other ?? ((await this._start.connect()) ? this._agent.client() : null);

		const url = chosen?.url ?? this._agent.connection()?.url;
		const own = this._agent.info();

		if (!client || !url) {
			return NO_REVIEWER;
		}

		// Without a choice too: which computer and account the connected agent is.
		await this._agents.known();

		const info = other ? await other.info() : own;
		const model = other ? '' : this._choice.model();

		return {
			worker: this._workers.direct(url, info?.agent.name ?? '', realModel(model, info?.model)),
			createSession: async (title) => {
				const session = await client.createSession(model ? { model } : {});

				await client.updateSession(session.id, { title }).catch(() => undefined);

				return session.id;
			},
			run: (sessionId, prompt) => runReview(client, sessionId, prompt),
		};
	}

	private _set(url: string, review: Review): void {
		this._reviews.update((all) => ({ ...all, [url]: review }));

		try {
			localStorage.setItem(this._key, JSON.stringify(this._reviews()));
		} catch {
			// Private mode: the reviews last until the page closes.
		}
	}

	private _read(): Record<string, Review> {
		if (!this._isBrowser) {
			return {};
		}

		try {
			const saved = JSON.parse(localStorage.getItem(this._key) ?? '{}') as Record<string, Review>;

			// A reload cuts the stream of a running review, so it can never finish here.
			for (const review of Object.values(saved)) {
				if (review.status === 'reviewing') {
					review.status = 'failed';
					review.text = 'The page was closed during the review. Run it again.';
				}
			}

			return saved;
		} catch {
			return {};
		}
	}
}
