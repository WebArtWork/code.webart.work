import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { form, maxLength, required, submit } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { TranslateDirective, TranslateService } from '@wawjs/ngx-translate';
import { ButtonDirective, ConfirmService, InputComponent } from '@wawjs/ngx-ui';
import type { SessionSummary } from '@wawjs/ai-api-schema';
import { describeError } from '../../feature/agent/agent-client';
import { AgentService } from '../../feature/agent/agent.service';
import type { Project } from '../../feature/projects/project.interface';
import { groupSessions, PROJECT_NAME_MAX } from '../../feature/projects/project.utils';
import { ProjectsService } from '../../feature/projects/projects.service';

/** Which project form is open: a new project, or renaming one. */
type Editing = { kind: 'new' } | { kind: 'rename'; projectId: string } | null;

@Component({
	imports: [
		RouterLink,
		DatePipe,
		NgTemplateOutlet,
		ButtonDirective,
		InputComponent,
		TranslateDirective,
	],
	templateUrl: './projects.component.html',
	styleUrl: './projects.component.scss',
})
export class ProjectsComponent {
	private readonly _agent = inject(AgentService);
	private readonly _router = inject(Router);
	private readonly _confirm = inject(ConfirmService);
	private readonly _translate = inject(TranslateService);

	protected readonly projectsService = inject(ProjectsService);
	protected readonly agentName = computed(() => this._agent.info()?.agent.name ?? '');
	protected readonly sessions = signal<SessionSummary[] | null>(null);
	protected readonly sessionsError = signal<string | null>(null);
	protected readonly actionError = signal<string | null>(null);
	/** The project a new session is being created in ('' for none). */
	protected readonly creatingIn = signal<string | null>(null);
	protected readonly saving = signal(false);
	protected readonly editing = signal<Editing>(null);
	protected readonly renamingId = computed(() => {
		const editing = this.editing();

		return editing?.kind === 'rename' ? editing.projectId : null;
	});

	protected readonly loading = computed(
		() =>
			(this.sessions() === null && !this.sessionsError()) ||
			this.projectsService.projects() === null,
	);
	protected readonly grouped = computed(() =>
		groupSessions(this.projectsService.projects() ?? [], this.sessions() ?? []),
	);
	protected readonly empty = computed(
		() => this.grouped().groups.length === 0 && this.grouped().unsorted.length === 0,
	);

	private readonly _nameModel = signal({ name: '' });
	protected readonly nameForm = form(this._nameModel, (path) => {
		required(path.name, { message: 'Give the project a name.' });
		maxLength(path.name, PROJECT_NAME_MAX, {
			message: `Use up to ${PROJECT_NAME_MAX} characters.`,
		});
	});

	constructor() {
		void this.loadSessions();
	}

	protected async loadSessions() {
		const client = this._agent.client();

		if (!client) {
			return;
		}

		this.sessionsError.set(null);

		try {
			this.sessions.set((await client.listSessions()).sessions);
		} catch (error) {
			this.sessionsError.set(describeError(error));
		}
	}

	protected startNew() {
		this._nameModel.set({ name: '' });
		this.editing.set({ kind: 'new' });
	}

	protected startRename(project: Project) {
		this._nameModel.set({ name: project.name });
		this.editing.set({ kind: 'rename', projectId: project.id });
	}

	protected cancelEdit() {
		this.editing.set(null);
	}

	protected async saveName(event: SubmitEvent) {
		event.preventDefault();
		const editing = this.editing();

		if (!editing) {
			return;
		}

		await submit(this.nameForm, async (fields) => {
			const { name } = fields().value();

			await this._run(async () => {
				if (editing.kind === 'new') {
					await this.projectsService.create(name);
				} else {
					await this.projectsService.rename(editing.projectId, name);
				}

				this.editing.set(null);
			});

			return undefined;
		});
	}

	protected remove(project: Project) {
		const count = project.sessionIds.length;

		this._confirm.confirm({
			header: this._translate.translate('Delete project?')(),
			message:
				`${project.name}: ` +
				this._translate.translate(
					count
						? 'its sessions stay on the agent and move to "Not in a project".'
						: 'it has no sessions.',
				)(),
			acceptLabel: this._translate.translate('Delete')(),
			rejectLabel: this._translate.translate('Cancel')(),
			acceptType: 'danger',
			accept: () => void this._run(() => this.projectsService.remove(project.id)),
		});
	}

	/** Creates a session on the agent, files it under the project and opens it. */
	protected async newSession(projectId: string | null) {
		const client = this._agent.client();

		if (!client || this.creatingIn() !== null) {
			return;
		}

		this.creatingIn.set(projectId ?? '');
		this.actionError.set(null);

		try {
			const session = await client.createSession({});

			if (projectId) {
				await this.projectsService.moveSession(session.id, projectId);
			}

			await this._router.navigate(['/session', session.id]);
		} catch (error) {
			this.actionError.set(describeError(error));
		} finally {
			this.creatingIn.set(null);
		}
	}

	protected move(session: SessionSummary, event: Event) {
		const value = (event.target as HTMLSelectElement).value;

		void this._run(() => this.projectsService.moveSession(session.id, value || null));
	}

	protected t(text: string): string {
		return this._translate.translate(text)();
	}

	protected sessionCount(count: number): string {
		return count === 1 ? this.t('1 session') : `${count} ${this.t('sessions')}`;
	}

	protected messages(count: number): string {
		return count === 1
			? this._translate.translate('1 message')()
			: `${count} ${this._translate.translate('messages')()}`;
	}

	private async _run(action: () => Promise<void>) {
		this.saving.set(true);
		this.actionError.set(null);

		try {
			await action();
		} catch (error) {
			this.actionError.set(describeError(error));
		} finally {
			this.saving.set(false);
		}
	}
}
