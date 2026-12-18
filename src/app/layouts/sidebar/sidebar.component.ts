import { isPlatformBrowser } from '@angular/common';
import { Component, DestroyRef, PLATFORM_ID, computed, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AiAgentStore } from '@wawjs/ai-ngx';
import { describeError } from '@wawjs/ai-client';
import { LanguageService, TranslateService } from '@wawjs/ngx-translate';
import { AvatarComponent, ThemeService } from '@wawjs/ngx-ui';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../feature/auth/auth.service';
import { ChoiceService } from '../../feature/choice/choice.service';
import { companyProfile } from '../../feature/company/company.data';
import { HostService } from '../../feature/host/host.service';
import { applySessionPrefs, groupSessions, PINNED_KEY, whenLabel } from '../../feature/shell/shell.model';
import { SessionPrefsService } from '../../feature/shell/session-prefs.service';
import { ShellService } from '../../feature/shell/shell.service';
import { TrPipe } from '../../shared/translate/tr.pipe';

/** How often the session list is read again while the app is open. */
const REFRESH_MS = 20_000;
/** Where this device keeps the preview address. */
const PREVIEW_KEY = `${environment.appId}.previewUrl`;

/** The address when it is http or https, otherwise an empty string (a link must never run script). */
function safeUrl(value: string | null): string {
	try {
		const url = new URL((value ?? '').trim());

		return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
	} catch {
		return '';
	}
}

/**
 * The left column of the app: new session, the places of the app, the agent's sessions by project,
 * and below them the agent, the theme, the language and the account. A drawer on a narrow screen.
 */
@Component({
	selector: 'app-sidebar',
	imports: [RouterLink, RouterLinkActive, AvatarComponent, TrPipe],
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
			class="side fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] -translate-x-full flex-col border-r border-[var(--c-border)] bg-[var(--c-bg-secondary)] transition-transform lg:static lg:z-auto lg:max-w-none lg:translate-x-0"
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

			<div class="px-3 pb-2 pt-1">
				<button
					class="theme-interactive theme-focus flex min-h-11 w-full items-center gap-3 rounded-xl bg-[var(--c-accent)] px-3 text-sm font-medium text-white hover:bg-[var(--c-accent-hover)] disabled:opacity-60"
					[disabled]="!client() || creating()"
					(click)="newSession()"
					type="button"
				>
					<span class="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
					{{ 'New session' | tr }}
				</button>
				@if (error()) {
					<p class="mt-2 text-xs text-red-600" role="alert">{{ error() }}</p>
				}
			</div>

			<nav class="flex flex-col gap-0.5 px-3 pb-2" [attr.aria-label]="'Places' | tr">
				<a class="side-link theme-interactive theme-focus" routerLink="/projects" routerLinkActive="side-link--active" ariaCurrentWhenActive="page">
					<span class="material-symbols-outlined text-[20px]" aria-hidden="true">folder_open</span>
					{{ 'Projects' | tr }}
				</a>
				<a class="side-link theme-interactive theme-focus" routerLink="/remote" routerLinkActive="side-link--active" ariaCurrentWhenActive="page">
					<span class="material-symbols-outlined text-[20px]" aria-hidden="true">devices</span>
					{{ 'Remote launch' | tr }}
				</a>
				<!-- A link to the project being tested on a phone or another computer; kept on this device only. -->
				@if (editingPreview()) {
					<form class="flex items-center gap-1 px-1 py-1" (submit)="savePreview($event)">
						<input
							#previewInput
							class="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--c-border)] bg-[var(--c-bg-primary)] px-3 text-sm outline-none"
							type="url"
							inputmode="url"
							placeholder="http://192.168.0.102:4200"
							[value]="previewUrl()"
							[attr.aria-label]="'Preview address' | tr"
						/>
						<button class="side-icon theme-interactive theme-focus" [attr.aria-label]="'Save' | tr" type="submit">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true">check</span>
						</button>
					</form>
				} @else if (previewUrl()) {
					<div class="flex items-center gap-1">
						<a class="side-link theme-interactive theme-focus min-w-0 flex-1" [href]="previewUrl()" target="_blank" rel="noopener">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true">smartphone</span>
							<span class="truncate">{{ 'Preview' | tr }}</span>
						</a>
						<button class="side-icon theme-interactive theme-focus" [attr.aria-label]="'Edit preview link' | tr" (click)="editingPreview.set(true)" type="button">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true">edit</span>
						</button>
					</div>
				} @else {
					<button class="side-link theme-interactive theme-focus" (click)="editingPreview.set(true)" type="button">
						<span class="material-symbols-outlined text-[20px]" aria-hidden="true">smartphone</span>
						{{ 'Set preview link' | tr }}
					</button>
				}
				@if (host.available()) {
					<a class="side-link theme-interactive theme-focus" routerLink="/computer" routerLinkActive="side-link--active" ariaCurrentWhenActive="page">
						<span class="material-symbols-outlined text-[20px]" aria-hidden="true">computer</span>
						{{ host.place() | tr }}
					</a>
				}
			</nav>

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
											[routerLink]="['/session', item.id]"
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
								{{ search() ? ('No session matches.' | tr) : ('No sessions yet. Start one above.' | tr) }}
							</p>
						} @else if (!client()) {
							<p class="px-2 py-3 text-sm text-[var(--c-text-muted)]">{{ 'Connect an agent to see its sessions.' | tr }}</p>
						}
					}
				</div>
			</div>

			<div class="flex flex-col gap-2 border-t border-[var(--c-border)] p-3">
				@if (agent(); as info) {
					<a class="side-agent theme-interactive theme-focus" routerLink="/connect" [attr.aria-label]="('Connected agent' | tr) + ' ' + info.agent.name + ', ' + info.model">
						<span class="side-agent__dot" aria-hidden="true"></span>
						<span class="min-w-0 flex-1">
							<span class="block truncate text-sm font-medium text-[var(--c-text-strong)]">{{ info.agent.name }}</span>
							<span class="block truncate text-xs text-[var(--c-text-muted)]">{{ info.model }}</span>
						</span>
					</a>
				} @else {
					<a class="side-link theme-interactive theme-focus" routerLink="/connect">
						<span class="material-symbols-outlined text-[20px]" aria-hidden="true">cable</span>
						{{ 'Connect an agent' | tr }}
					</a>
				}

				<div class="flex items-center gap-1">
					@if (account(); as user) {
						<a class="side-link theme-interactive theme-focus min-w-0 flex-1" routerLink="/profile" routerLinkActive="side-link--active" ariaCurrentWhenActive="page" [attr.aria-label]="('Profile and settings of' | tr) + ' ' + (user.name || user.email)">
							<wavatar [image]="user.photoUrl || undefined" [label]="user.name || user.email" />
							<span class="truncate">{{ user.name || user.email }}</span>
						</a>
					} @else {
						<a class="side-link theme-interactive theme-focus min-w-0 flex-1" routerLink="/profile">
							<span class="material-symbols-outlined text-[20px]" aria-hidden="true">settings</span>
							{{ 'Settings' | tr }}
						</a>
					}
					<button class="side-icon theme-interactive theme-focus" [attr.aria-label]="languageLabel()" (click)="nextLanguage()" type="button">
						<span class="text-xs font-semibold uppercase">{{ languageCode() }}</span>
					</button>
					<button class="side-icon theme-interactive theme-focus" [attr.aria-label]="modeLabel()" (click)="toggleMode()" type="button">
						<!-- Both icons are rendered; the stylesheet shows the one for <html data-mode>, set before first paint. -->
						<span class="side-mode side-mode--light material-symbols-outlined text-[20px]" aria-hidden="true">dark_mode</span>
						<span class="side-mode side-mode--dark material-symbols-outlined text-[20px]" aria-hidden="true">light_mode</span>
					</button>
				</div>
			</div>
		</aside>
	`,
	styleUrl: './sidebar.component.scss',
})
export class SidebarComponent {
	private readonly _store = inject(AiAgentStore);
	private readonly _router = inject(Router);
	private readonly _choice = inject(ChoiceService);
	private readonly _theme = inject(ThemeService);
	private readonly _translate = inject(TranslateService);
	private readonly _languages = inject(LanguageService);
	private readonly _isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

	protected readonly shell = inject(ShellService);
	protected readonly prefs = inject(SessionPrefsService);
	protected readonly pinnedKey = PINNED_KEY;
	protected readonly host = inject(HostService);
	protected readonly company = companyProfile;
	protected readonly client = this._store.client;
	protected readonly agent = this._store.info;
	protected readonly account = inject(AuthService).account;
	protected readonly search = signal('');
	protected readonly creating = signal(false);
	protected readonly error = signal('');
	/** The address of the project under test (for example http://192.168.0.102:4200); this device only, never synced or committed. */
	protected readonly previewUrl = signal(this._isBrowser ? safeUrl(localStorage.getItem(PREVIEW_KEY)) : '');
	protected readonly editingPreview = signal(false);
	/** The session whose delete button was pressed once; a second press deletes it. */
	protected readonly confirmDelete = signal('');
	protected readonly deleting = signal(false);
	protected readonly showArchived = signal(false);
	protected readonly menuFor = signal('');
	protected readonly renaming = signal('');
	protected readonly archivedCount = computed(() => this.shell.sessions().filter((item) => this.prefs.archived().has(item.id)).length);
	protected readonly groups = computed(() =>
		applySessionPrefs(
			groupSessions(this.shell.sessions(), this.shell.projects(), this.search()),
			this.prefs.pinned(),
			this.prefs.archived(),
			this.showArchived(),
		),
	);
	protected readonly languageCode = computed(() => this._languages.language().toUpperCase());
	protected readonly languageLabel = computed(() => {
		this._languages.language();
		return this._translate.translate('Switch language to')() + ' ' + this._next().nativeName;
	});
	protected readonly modeLabel = computed(() => {
		this._languages.language();
		return this._theme.mode() === 'dark'
			? this._translate.translate('Switch to light mode')()
			: this._translate.translate('Switch to dark mode')();
	});

	constructor() {
		// The list follows the connection, every page change and a slow timer.
		effect(() => {
			this.client();
			void this.shell.refresh();
		});

		this._router.events.subscribe((event) => {
			if (event instanceof NavigationEnd) {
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

	protected async newSession() {
		const client = this.client();

		if (!client || this.creating()) {
			return;
		}

		this.creating.set(true);
		this.error.set('');

		try {
			const model = this._choice.model();
			const created = await client.createSession(model ? { model } : {});

			await this._router.navigate(['/session', created.id]);
			void this.shell.refresh();
		} catch (error) {
			this.error.set(describeError(error));
		} finally {
			this.creating.set(false);
		}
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
			this.error.set(describeError(error));
		} finally {
			this.renaming.set('');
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
			if (this._router.url.startsWith(`/session/${id}`)) {
				await this._router.navigate(['/projects']);
			}

			await this.shell.refresh();
		} catch (error) {
			this.error.set(describeError(error));
		} finally {
			this.closeMenu();
			this.deleting.set(false);
		}
	}

	protected savePreview(event: Event) {
		event.preventDefault();

		const input = (event.target as HTMLFormElement).querySelector('input');
		const url = safeUrl(input?.value ?? '');

		if (url) {
			localStorage.setItem(PREVIEW_KEY, url);
		} else {
			localStorage.removeItem(PREVIEW_KEY);
		}

		this.previewUrl.set(url);
		this.editingPreview.set(false);
	}

	protected toggleMode() {
		this._theme.setMode(this._theme.mode() === 'dark' ? 'light' : 'dark');
	}

	protected nextLanguage() {
		void this._translate.setLanguage(this._next().code);
	}

	private _next(): { code: string; nativeName: string } {
		const all = this._languages.languages() as { code: string; nativeName?: string; name?: string }[];
		const index = all.findIndex((item) => item.code === this._languages.language());
		const next = all[(index + 1) % Math.max(all.length, 1)] ?? { code: 'en' };

		return { code: next.code, nativeName: next.nativeName ?? next.name ?? next.code };
	}
}
