import { isPlatformBrowser } from '@angular/common';
import { Component, DestroyRef, PLATFORM_ID, computed, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { LanguageService } from '@wawjs/ngx-translate';
import { AvatarComponent } from '@wawjs/ngx-ui';
import { AuthService } from '../../feature/auth/auth.service';
import { companyProfile } from '../../feature/company/company.data';
import { HostService } from '../../feature/host/host.service';
import { AccountProjectsService } from '../../feature/projects/account-projects.service';
import { projectPin, sidebarProjects, type AccountProject } from '../../feature/projects/account-projects.utils';
import { ReviewService } from '../../feature/review/review.service';
import { applySessionPrefs, groupSessions, PINNED_KEY, whenLabel } from '../../feature/shell/shell.model';
import { SessionPrefsService } from '../../feature/shell/session-prefs.service';
import { ShellService } from '../../feature/shell/shell.service';
import { resizableSize } from '../../shared/resizer/resizable-size';
import { ResizerComponent } from '../../shared/resizer/resizer.component';
import { TrPipe } from '../../shared/translate/tr.pipe';
import { agentError } from '../../shared/agent-error/agent-error';

/** How often the session list is read again while the app is open. */
const REFRESH_MS = 20_000;
/** The project of an address such as /project/abc/session/1; empty for other pages. */
const projectIn = (url: string) => /^\/project\/([^/?#]+)/.exec(url)?.[1] ?? '';

/**
 * The left column of the app: the logo (opens Projects), the account's projects, the agent's sessions by project,
 * and below them the account with the settings icon. A drawer on a narrow screen.
 */
@Component({
	selector: 'app-sidebar',
	imports: [RouterLink, RouterLinkActive, AvatarComponent, ResizerComponent, TrPipe],
	host: { '(document:keydown.escape)': 'shell.toggleDrawer(false)' },
	template: `
		@if (shell.drawer()) {
			<button
				class="fixed inset-0 z-40 bg-black/40 lg:hidden"
				[attr.aria-label]="'Close menu' | tr"
				(click)="shell.toggleDrawer(false)"
				type="button"
			></button>
		}

		<aside
			class="side fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] -translate-x-full flex-col border-r border-[var(--c-border)] bg-[var(--c-bg-secondary)] transition-transform lg:relative lg:z-10 lg:w-[var(--side-width)] lg:max-w-[40vw] lg:shrink-0 lg:translate-x-0 lg:border-r-0"
			[style.--side-width]="width.value() + 'px'"
			[class.translate-x-0]="shell.drawer()"
			[attr.aria-label]="'Main navigation' | tr"
		>
			<div class="flex items-center gap-3 px-4 pb-2 pt-4">
				<a class="theme-focus flex min-w-0 flex-1 items-center gap-3 rounded-md" routerLink="/projects">
					<img class="h-8 w-8" src="logo.png" alt="" width="32" height="32" />
					<span class="truncate text-lg font-semibold text-[var(--c-text-strong)]">{{ company.name }}</span>
				</a>
				<div class="lg:hidden">
					<button
						class="side-icon theme-interactive theme-focus"
						[attr.aria-label]="'Close menu' | tr"
						(click)="shell.toggleDrawer(false)"
						type="button"
					>
						<span class="material-symbols-outlined text-[22px]" aria-hidden="true">close</span>
					</button>
				</div>
			</div>

			@if (error()) {
				<p class="px-4 pb-2 text-xs text-red-600" role="alert">{{ error() | tr }}</p>
			}

			@if (host.available()) {
				<nav class="flex flex-col gap-0.5 px-3 pb-2" [attr.aria-label]="'Places' | tr">
					<a class="side-link theme-interactive theme-focus" routerLink="/computer" routerLinkActive="side-link--active" ariaCurrentWhenActive="page">
						<span class="material-symbols-outlined text-[20px]" aria-hidden="true">computer</span>
						{{ host.place() | tr }}
					</a>
				</nav>
			}

			<div class="flex min-h-0 flex-1 flex-col border-t border-[var(--c-border)] pt-2">
				@if (client()) {
					<div class="px-3 pb-2">
						<label class="side-search flex min-h-10 items-center gap-2 rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-primary)] px-3 text-sm">
							<span class="material-symbols-outlined text-[18px] text-[var(--c-text-muted)]" aria-hidden="true">search</span>
							<input
								class="min-w-0 flex-1 bg-transparent outline-none placeholder:text-[var(--c-text-muted)]"
								type="search"
								[value]="search()"
								(input)="search.set($any($event.target).value)"
								[attr.aria-label]="'Search sessions' | tr"
								[placeholder]="'Search sessions' | tr"
							/>
						</label>
					</div>
				}

				<div class="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
					@if (projects().length) {
						<nav class="flex flex-col gap-0.5" [attr.aria-label]="'Projects' | tr">
							@for (project of projects(); track project.id) {
								<div class="relative flex items-center gap-1">
									@if (renaming() === projectPin(project.id)) {
										<form class="flex min-w-0 flex-1 items-center gap-1" (submit)="saveProjectName($event, project)">
											<input
												id="rename-{{ projectPin(project.id) }}"
												class="min-h-10 min-w-0 flex-1 rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-primary)] px-3 text-sm outline-none"
												type="text"
												maxlength="80"
												[value]="project.name"
												[attr.aria-label]="'Rename' | tr"
												(keydown.escape)="renaming.set('')"
											/>
											<button class="side-icon theme-interactive theme-focus" [attr.aria-label]="'Rename' | tr" type="submit">
												<span class="material-symbols-outlined text-[20px]" aria-hidden="true">check</span>
											</button>
										</form>
									} @else {
										<a class="side-link theme-interactive theme-focus min-w-0 flex-1" [routerLink]="['/project', project.id]" routerLinkActive="side-link--active" ariaCurrentWhenActive="page">
											<span class="material-symbols-outlined shrink-0 text-[20px]" aria-hidden="true">folder</span>
											<span class="min-w-0 flex-1 truncate">{{ project.name }}</span>
											@if (prefs.pinned().has(projectPin(project.id))) {
												<span class="material-symbols-outlined shrink-0 text-[16px] text-[var(--c-text-muted)]" aria-hidden="true">push_pin</span>
											}
										</a>
										<button
											class="side-icon theme-interactive theme-focus"
											[attr.aria-label]="('More actions' | tr) + ': ' + project.name"
											[attr.aria-expanded]="menuFor() === projectPin(project.id)"
											aria-haspopup="menu"
											(click)="openMenu(projectPin(project.id))"
											type="button"
										>
											<span class="material-symbols-outlined text-[20px]" aria-hidden="true">more_horiz</span>
										</button>
										@if (menuFor() === projectPin(project.id)) {
											<button class="fixed inset-0 z-20 cursor-default" [attr.aria-label]="'Cancel' | tr" (click)="closeMenu()" type="button"></button>
											<div class="absolute right-0 top-10 z-30 w-52 rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-primary)] p-1 shadow-lg" role="menu" (keydown.escape)="closeMenu()">
												@if (confirmDelete() === projectPin(project.id)) {
													<p class="px-3 py-2 text-sm text-[var(--c-text-strong)]">{{ 'Delete project?' | tr }}</p>
													<button class="side-link theme-interactive theme-focus w-full text-red-600" role="menuitem" [disabled]="deleting()" (click)="deleteProject(project)" type="button">
														<span class="material-symbols-outlined text-[20px]" aria-hidden="true">delete</span>
														{{ 'Delete' | tr }}
													</button>
													<button class="side-link theme-interactive theme-focus w-full" role="menuitem" (click)="closeMenu()" type="button">
														<span class="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
														{{ 'Cancel' | tr }}
													</button>
												} @else {
													<button class="side-link theme-interactive theme-focus w-full" role="menuitem" (click)="startRename(projectPin(project.id))" type="button">
														<span class="material-symbols-outlined text-[20px]" aria-hidden="true">edit</span>
														{{ 'Rename' | tr }}
													</button>
													<button class="side-link theme-interactive theme-focus w-full" role="menuitem" (click)="togglePinned(projectPin(project.id))" type="button">
														<span class="material-symbols-outlined text-[20px]" aria-hidden="true">push_pin</span>
														{{ (prefs.pinned().has(projectPin(project.id)) ? 'Unpin' : 'Pin') | tr }}
													</button>
													@if (accountProjects.canDelete(project)) {
														<button class="side-link theme-interactive theme-focus w-full text-red-600" role="menuitem" (click)="confirmDelete.set(projectPin(project.id))" type="button">
															<span class="material-symbols-outlined text-[20px]" aria-hidden="true">delete</span>
															{{ 'Delete' | tr }}
														</button>
													}
												}
											</div>
										}
									}
								</div>
							}
						</nav>
					}
					@for (group of groups(); track group.key) {
						<p class="px-2 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-[var(--c-text-muted)]">
							{{ group.key === pinnedKey ? ('Pinned' | tr) : group.name || ('Sessions' | tr) }}
						</p>
							@for (item of group.sessions; track item.id) {
								<div class="relative flex items-center gap-1">
									@if (renaming() === item.id) {
										<form class="flex min-w-0 flex-1 items-center gap-1" (submit)="saveRename($event, item.id)">
											<input
												id="rename-{{ item.id }}"
												class="min-h-10 min-w-0 flex-1 rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-primary)] px-3 text-sm outline-none"
												type="text"
												[value]="item.title || ''"
												[attr.aria-label]="'Rename' | tr"
												(keydown.escape)="renaming.set('')"
											/>
											<button class="side-icon theme-interactive theme-focus" [attr.aria-label]="'Rename' | tr" type="submit">
												<span class="material-symbols-outlined text-[20px]" aria-hidden="true">check</span>
											</button>
										</form>
									} @else {
										<a
											class="side-session theme-interactive theme-focus min-w-0 flex-1"
											[routerLink]="accountProjects.sessionLink(item.id)"
											routerLinkActive="side-session--active"
											ariaCurrentWhenActive="page"
										>
											@if (prefs.pinned().has(item.id)) {
												<span class="material-symbols-outlined text-[16px] text-[var(--c-text-muted)]" aria-hidden="true">push_pin</span>
											}
											<span class="min-w-0 flex-1 truncate">{{ item.title || ('Untitled session' | tr) }}</span>
											<span class="shrink-0 text-xs text-[var(--c-text-muted)]">{{ when(item.updatedAt) }}</span>
										</a>
										<button
											class="side-icon theme-interactive theme-focus"
											[attr.aria-label]="'More actions' | tr"
											[attr.aria-expanded]="menuFor() === item.id"
											aria-haspopup="menu"
											(click)="openMenu(item.id)"
											type="button"
										>
											<span class="material-symbols-outlined text-[20px]" aria-hidden="true">more_horiz</span>
										</button>
										@if (menuFor() === item.id) {
											<button class="fixed inset-0 z-20 cursor-default" [attr.aria-label]="'Cancel' | tr" (click)="closeMenu()" type="button"></button>
											<div
												class="absolute right-0 top-10 z-30 w-52 rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-primary)] p-1 shadow-lg"
												role="menu"
												(keydown.escape)="closeMenu()"
											>
												@if (confirmDelete() === item.id) {
													<p class="px-3 py-2 text-sm text-[var(--c-text-strong)]">{{ 'Delete session?' | tr }}</p>
													<button class="side-link theme-interactive theme-focus w-full text-red-600" role="menuitem" [disabled]="deleting()" (click)="deleteSession(item.id)" type="button">
														<span class="material-symbols-outlined text-[20px]" aria-hidden="true">delete</span>
														{{ 'Delete' | tr }}
													</button>
													<button class="side-link theme-interactive theme-focus w-full" role="menuitem" (click)="closeMenu()" type="button">
														<span class="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
														{{ 'Cancel' | tr }}
													</button>
												} @else {
													<button class="side-link theme-interactive theme-focus w-full" role="menuitem" (click)="startRename(item.id)" type="button">
														<span class="material-symbols-outlined text-[20px]" aria-hidden="true">edit</span>
														{{ 'Rename' | tr }}
													</button>
													<button class="side-link theme-interactive theme-focus w-full" role="menuitem" (click)="togglePinned(item.id)" type="button">
														<span class="material-symbols-outlined text-[20px]" aria-hidden="true">push_pin</span>
														{{ (prefs.pinned().has(item.id) ? 'Unpin' : 'Pin') | tr }}
													</button>
													<button class="side-link theme-interactive theme-focus w-full" role="menuitem" (click)="toggleArchived(item.id)" type="button">
														<span class="material-symbols-outlined text-[20px]" aria-hidden="true">{{ prefs.archived().has(item.id) ? 'unarchive' : 'archive' }}</span>
														{{ (prefs.archived().has(item.id) ? 'Unarchive' : 'Archive') | tr }}
													</button>
													<button class="side-link theme-interactive theme-focus w-full text-red-600" role="menuitem" (click)="confirmDelete.set(item.id)" type="button">
														<span class="material-symbols-outlined text-[20px]" aria-hidden="true">delete</span>
														{{ 'Delete' | tr }}
													</button>
												}
											</div>
										}
									}
								</div>
							}
					} @empty {
						@if (client() && shell.loaded()) {
							<p class="px-2 py-3 text-sm text-[var(--c-text-muted)]">
								{{ search() ? ('No session matches.' | tr) : ('No sessions yet.' | tr) }}
							</p>
						}
					}
					@if (archivedCount()) {
						<button class="side-link theme-interactive theme-focus mt-2 w-full" [attr.aria-pressed]="showArchived()" (click)="showArchived.set(!showArchived())" type="button">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true">{{ showArchived() ? 'unarchive' : 'archive' }}</span>
							<span class="min-w-0 flex-1 truncate text-left">{{ (showArchived() ? 'Hide archived' : 'Show archived') | tr }}</span>
							<span class="text-xs text-[var(--c-text-muted)]">{{ archivedCount() }}</span>
						</button>
					}
				</div>
			</div>

			<div class="flex flex-col gap-2 border-t border-[var(--c-border)] p-3">
				<div class="flex items-center gap-1">
					@if (account(); as user) {
						<a class="side-link theme-interactive theme-focus min-w-0 flex-1" routerLink="/profile" routerLinkActive="side-link--active" [routerLinkActiveOptions]="{ exact: true }" ariaCurrentWhenActive="page" [attr.aria-label]="('Profile and settings of' | tr) + ' ' + (user.name || user.email)">
							<wavatar [image]="user.photoUrl || undefined" [label]="user.name || user.email" />
							<span class="truncate">{{ user.name || user.email }}</span>
						</a>
					} @else {
						<a class="side-link theme-interactive theme-focus min-w-0 flex-1" routerLink="/profile">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true">account_circle</span>
							{{ 'Profile' | tr }}
						</a>
					}
					<a class="side-icon theme-interactive theme-focus" routerLink="/settings" routerLinkActive="side-link--active" ariaCurrentWhenActive="page" [attr.aria-label]="'Settings' | tr">
						<span class="material-symbols-outlined text-[20px]" aria-hidden="true">settings</span>
					</a>
				</div>
			</div>
			<app-resizer class="!absolute inset-y-0 right-0 hidden lg:block" [size]="width" [attr.aria-label]="'Resize the sidebar' | tr" />
		</aside>
	`,
	styleUrl: './sidebar.component.scss',
})
export class SidebarComponent {
	private readonly _store = inject(AiAgentStore);
	private readonly _router = inject(Router);
	private readonly _languages = inject(LanguageService);
	private readonly _isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

	/** In pixels; the drawer on a narrow screen keeps its own width. */
	protected readonly width = resizableSize('sidebar', { initial: 288, min: 200, max: 480 });
	protected readonly shell = inject(ShellService);
	private readonly _reviewSessions = inject(ReviewService).sessionIds;
	protected readonly accountProjects = inject(AccountProjectsService);
	protected readonly projectPin = projectPin;
	/** The project whose page is open; it is listed even when it is not among the ones shown. */
	private readonly _openProject = signal(projectIn(this._router.url));
	protected readonly projects = computed(() => {
		const all = this.accountProjects.projects() ?? [];
		const shown = sidebarProjects(all, this.prefs.pinned());
		const open = all.find((item) => item.id === this._openProject());

		return open && !shown.includes(open) ? [...shown, open] : shown;
	});
	protected readonly prefs = inject(SessionPrefsService);
	protected readonly pinnedKey = PINNED_KEY;
	protected readonly host = inject(HostService);
	protected readonly company = companyProfile;
	protected readonly client = this._store.client;
	protected readonly account = inject(AuthService).account;
	protected readonly search = signal('');
	protected readonly error = signal('');
	/** The session whose delete button was pressed once; a second press deletes it. */
	protected readonly confirmDelete = signal('');
	protected readonly deleting = signal(false);
	protected readonly showArchived = signal(false);
	protected readonly menuFor = signal('');
	protected readonly renaming = signal('');
	protected readonly archivedCount = computed(() => this.shell.sessions().filter((item) => this.prefs.archived().has(item.id)).length);
	protected readonly groups = computed(() =>
		applySessionPrefs(
			groupSessions(
				this.shell.sessions().filter((item) => !this._reviewSessions().has(item.id)),
				this.shell.projects(),
				this.search(),
			),
			this.prefs.pinned(),
			this.prefs.archived(),
			this.showArchived(),
		),
	);
	constructor() {
		// The list follows the connection, every page change and a slow timer.
		effect(() => {
			this.client();
			void this.shell.refresh();
		});

		this._router.events.subscribe((event) => {
			if (event instanceof NavigationEnd) {
				this._openProject.set(projectIn(event.urlAfterRedirects));
				this.shell.toggleDrawer(false);
				void this.shell.refresh();
			}
		});

		if (this._isBrowser) {
			const timer = setInterval(() => void this.shell.refresh(), REFRESH_MS);

			inject(DestroyRef).onDestroy(() => clearInterval(timer));
		}
	}

	protected when(iso: string): string {
		return whenLabel(iso, new Date(), this._languages.language());
	}

	protected openMenu(id: string) {
		this.confirmDelete.set('');
		this.menuFor.set(this.menuFor() === id ? '' : id);
	}

	protected closeMenu() {
		this.menuFor.set('');
		this.confirmDelete.set('');
	}

	protected togglePinned(id: string) {
		this.prefs.togglePinned(id);
		this.closeMenu();
	}

	protected toggleArchived(id: string) {
		this.prefs.toggleArchived(id);
		this.closeMenu();
	}

	protected startRename(id: string) {
		this.closeMenu();
		this.renaming.set(id);
		setTimeout(() => document.getElementById('rename-' + id)?.focus());
	}

	protected async saveRename(event: Event, id: string) {
		event.preventDefault();

		const client = this.client();
		const title = ((event.target as HTMLFormElement).querySelector('input')?.value ?? '').trim();

		if (!client || !title) {
			this.renaming.set('');
			return;
		}

		try {
			await client.updateSession(id, { title });
			await this.shell.refresh();
		} catch (error) {
			this.error.set(agentError(error));
		} finally {
			this.renaming.set('');
		}
	}

	protected async saveProjectName(event: Event, project: AccountProject) {
		event.preventDefault();

		const name = (event.target as HTMLFormElement).querySelector('input')?.value ?? '';

		this.renaming.set('');
		this.error.set('');

		try {
			await this.accountProjects.rename(project, name);
		} catch (error) {
			console.error(error);
			this.error.set('Could not save the project. Try again.');
		}
	}

	/** The page of a deleted project finds it gone and goes back to the list. */
	protected async deleteProject(project: AccountProject) {
		this.closeMenu();
		this.error.set('');

		try {
			await this.accountProjects.remove(project);
		} catch (error) {
			console.error(error);
			this.error.set('Could not delete the project. Try again.');
		}
	}

	protected async deleteSession(id: string) {
		const client = this.client();

		if (!client || this.deleting()) {
			return;
		}

		this.deleting.set(true);
		this.error.set('');

		try {
			await client.deleteSession(id);
			this.prefs.forget(id);

			// Leave the page of a session that no longer exists.
			if (this._router.url.split(/[?#]/)[0].endsWith(`/session/${id}`)) {
				const link = this.accountProjects.sessionLink(id);

				await this._router.navigate(link[0] === '/project' ? link.slice(0, 2) : ['/projects']);
			}

			await this.shell.refresh();
		} catch (error) {
			this.error.set(agentError(error));
		} finally {
			this.closeMenu();
			this.deleting.set(false);
		}
	}
}
