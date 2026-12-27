import { isPlatformBrowser } from '@angular/common';
import { computed, inject, PLATFORM_ID, Service, signal } from '@angular/core';
import { AgentClient } from '@wawjs/ai-client';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { environment } from '../../../environments/environment';
import { agentError } from '../../shared/agent-error/agent-error';
import { ChoiceService } from '../choice/choice.service';
import { ProjectAgentsService, REVIEWER } from '../choice/project-agents.service';
import { pullRequestChanges, type PullRequest } from '../github/github.api';
import { StartService } from '../start/start.service';
import { reviewPrompt, reviewSessions, reviewVerdict, runReview, type Review } from './review.model';

/**
 * Code reviews of pull requests. Each is a session on the connected device, kept out of the session
 * lists; its status and answer are remembered on this device.
 */
@Service()
export class ReviewService {
	private readonly _agent = inject(AiAgentStore);
	private readonly _choice = inject(ChoiceService);
	private readonly _agents = inject(ProjectAgentsService);
	private readonly _start = inject(StartService);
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

	/** Reviews the pull request. False when no device is connected. */
	async start(pull: PullRequest): Promise<boolean> {
		if (this._starting.has(pull.url) || this.review(pull.url)?.status === 'reviewing') {
			return true;
		}

		this._starting.add(pull.url);

		const chosen = await this._agents.find(REVIEWER);
		// Another agent than the connected one reviews without a switch, on its own default model.
		const other = chosen && chosen.url !== this._agent.connection()?.url ? new AgentClient(chosen) : null;
		const client = other ?? (await this._start
			.connect()
			.then((connected) => (connected ? this._agent.client() : null))
			.finally(() => this._starting.delete(pull.url)));

		this._starting.delete(pull.url);

		if (!client) {
			return false;
		}

		const earlier = reviewSessions(this.review(pull.url));
		const review: Review = { status: 'reviewing', text: '', sessionId: '', headSha: pull.headSha, earlier };

		this._set(pull.url, review);
		void (async () => {
			try {
				const { diff, headSha } = await pullRequestChanges(pull.repository, pull.number);

				// The review belongs to the commit it reads, which may be newer than the list's.
				review.headSha = headSha;
				const model = other ? '' : this._choice.model();
				const session = await client.createSession(model ? { model } : {});

				this._set(pull.url, { ...review, sessionId: session.id });
				await client.updateSession(session.id, { title: `Review ${pull.repository}#${pull.number}` }).catch(() => undefined);

				const answer = await runReview(client, session.id, reviewPrompt(pull.title, diff));

				this._set(pull.url, { ...review, sessionId: session.id, ...reviewVerdict(answer) });
			} catch (error) {
				this._set(pull.url, {
					...review,
					sessionId: this.review(pull.url)?.sessionId ?? '',
					status: 'failed',
					text: agentError(error),
				});
			}
		})();

		return true;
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
