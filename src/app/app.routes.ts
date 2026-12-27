import { Routes } from '@angular/router';
import { buildRouteMeta } from '@wawjs/ngx-default';
import { hostPageGuard, signedInGuard, signedOutGuard } from './feature/auth/auth.guards';
import { companyProfile } from './feature/company/company.data';
import { agentGuard, desktopHomeGuard } from './feature/start/start.guards';

// Titles and descriptions are SEO text, written in the default language (Ukrainian).
const PRIVATE = 'noindex, nofollow';

const notFoundRoute = {
	data: { site: true, meta: { title: 'Сторінку не знайдено', robots: PRIVATE } },
	loadComponent: () =>
		import('./pages/not-found/not-found.component').then((m) => m.NotFoundComponent),
};

export const routes: Routes = [
	{
		path: '',
		pathMatch: 'full',
		canActivate: [desktopHomeGuard],
		data: {
			site: true,
			meta: {
				...buildRouteMeta(companyProfile, '/'),
				// The full title already names the app, so it gets no " | name" suffix.
				title: companyProfile.defaultSeo.title,
				titleSuffix: '',
			},
		},
		loadComponent: () =>
			import('./pages/landing/landing.component').then((m) => m.LandingComponent),
	},
	{
		path: 'auth',
		data: { site: true, meta: { title: 'Вхід', robots: PRIVATE } },
		canActivate: [signedOutGuard],
		loadComponent: () => import('./pages/auth/auth.component').then((m) => m.AuthComponent),
	},
	{
		// Opened in the system browser by the desktop app to sign in with Google.
		path: 'desktop-auth',
		data: { site: true, meta: { title: 'Вхід у застосунок для комп’ютера', robots: PRIVATE } },
		loadComponent: () =>
			import('./pages/desktop-auth/desktop-auth.component').then(
				(m) => m.DesktopAuthComponent,
			),
	},
	{
		// Shows the code that links a server without a browser (waw-code-device link).
		path: 'link-device',
		data: { site: true, meta: { title: 'Під’єднати сервер', robots: PRIVATE } },
		loadComponent: () =>
			import('./pages/link-device/link-device.component').then((m) => m.LinkDeviceComponent),
	},
	// The old addresses of the settings tabs; the query (?next=) is kept.
	{ path: 'connect', pathMatch: 'full', redirectTo: 'settings/devices' },
	{ path: 'remote', pathMatch: 'full', redirectTo: 'settings/devices' },
	{
		path: 'projects',
		data: { meta: { title: 'Проєкти', robots: PRIVATE } },
		canActivate: [signedInGuard],
		loadComponent: () =>
			import('./pages/projects/projects.component').then((m) => m.ProjectsComponent),
		children: [
			{
				path: 'new-org',
				data: { meta: { title: 'Нова організація', robots: PRIVATE } },
				loadComponent: () =>
					import('./pages/organization/organization-new.component').then((m) => m.OrganizationNewComponent),
			},
			{
				path: 'new',
				data: { meta: { title: 'Новий проєкт', robots: PRIVATE } },
				loadComponent: () => import('./pages/projects/project-new.component').then((m) => m.ProjectNewComponent),
			},
			{
				path: 'project/:projectId',
				data: { meta: { title: 'Проєкт', robots: PRIVATE } },
				loadComponent: () => import('./pages/projects/project-details.component').then((m) => m.ProjectDetailsComponent),
			},
			{
				path: 'org/:orgId',
				data: { meta: { title: 'Організація', robots: PRIVATE } },
				loadComponent: () =>
					import('./pages/organization/organization.component').then((m) => m.OrganizationComponent),
			},
		],
	},
	{
		path: 'create',
		data: { meta: { title: 'Новий проєкт', robots: PRIVATE } },
		canActivate: [signedInGuard],
		loadComponent: () => import('./pages/project/project.component').then((m) => m.ProjectComponent),
	},
	{
		path: 'project/:id/repository',
		data: { meta: { title: 'Додати репозиторій', robots: PRIVATE } },
		canActivate: [signedInGuard],
		loadComponent: () =>
			import('./pages/project-repository/project-repository.component').then((m) => m.ProjectRepositoryComponent),
	},
	{
		// A project's page; its sessions, pull requests and issues open in the second column.
		path: 'project/:id',
		data: { meta: { title: 'Проєкт', robots: PRIVATE } },
		canActivate: [signedInGuard],
		loadComponent: () => import('./pages/project/project.component').then((m) => m.ProjectComponent),
		children: [
			{
				path: 'session',
				data: { meta: { title: 'Нова сесія', robots: PRIVATE } },
				loadComponent: () =>
					import('./pages/project-session/project-session.component').then((m) => m.ProjectSessionComponent),
			},
			{
				path: 'session/:id',
				data: { column: true, meta: { title: 'Сесія', robots: PRIVATE } },
				canActivate: [agentGuard],
				loadComponent: () =>
					import('./pages/session/session.component').then((m) => m.SessionComponent),
			},
			{
				// A session on another device of the account.
				path: 'remote/:deviceId/:sessionId',
				data: { column: true, meta: { title: 'Віддалена сесія', robots: PRIVATE } },
				loadComponent: () =>
					import('./pages/remote/remote-session.component').then((m) => m.RemoteSessionComponent),
			},
			{
				path: 'pull/:owner/:name/:number',
				data: { meta: { title: 'Запит на злиття', robots: PRIVATE } },
				loadComponent: () =>
					import('./pages/project/project-pull.component').then((m) => m.ProjectPullComponent),
			},
			{
				path: 'issue/:owner/:name/:number',
				data: { meta: { title: 'Завдання', robots: PRIVATE } },
				loadComponent: () =>
					import('./pages/project/project-issue.component').then((m) => m.ProjectIssueComponent),
			},
		],
	},
	// The project pages were here before; /profile alone is the account's.
	{ path: 'profile/:id', redirectTo: 'project/:id' },
	{
		path: 'session/:id',
		data: { meta: { title: 'Сесія', robots: PRIVATE } },
		canActivate: [signedInGuard, agentGuard],
		loadComponent: () =>
			import('./pages/session/session.component').then((m) => m.SessionComponent),
	},
	{
		// The agent host: this computer in the desktop app, or the server this site is served by.
		path: 'computer',
		data: { meta: { title: 'Агенти на цьому комп’ютері або сервері', robots: PRIVATE } },
		canActivate: [hostPageGuard],
		loadComponent: () =>
			import('./pages/computer/computer.component').then((m) => m.ComputerComponent),
	},
	{
		path: 'remote/:deviceId/:sessionId',
		data: { meta: { title: 'Віддалена сесія', robots: PRIVATE } },
		canActivate: [signedInGuard],
		loadComponent: () =>
			import('./pages/remote/remote-session.component').then((m) => m.RemoteSessionComponent),
	},
	{
		path: 'settings',
		canActivate: [signedInGuard],
		loadComponent: () =>
			import('./pages/settings/settings.component').then((m) => m.SettingsComponent),
		children: [
			{ path: '', pathMatch: 'full', redirectTo: 'devices' },
			{
				path: 'devices',
				data: { meta: { title: 'Пристрої', robots: PRIVATE } },
				loadComponent: () =>
					import('./pages/connect/connect.component').then((m) => m.ConnectComponent),
			},
			// Organizations moved to the Projects page.
			{ path: 'organizations', redirectTo: '/projects' },
			// The Agent tab is gone: agents are chosen on their devices.
			{ path: 'agent', redirectTo: 'devices' },
			{ path: 'remote', redirectTo: 'devices' },
		],
	},
	{
		path: 'profile',
		data: { meta: { title: 'Профіль і налаштування', robots: PRIVATE } },
		canActivate: [signedInGuard],
		loadComponent: () =>
			import('./pages/profile/profile.component').then((m) => m.ProfileComponent),
	},
	// Prerendered to 404/index.html; the deploy workflow publishes the browser shell as 404.html so
	// deep links into the app work on GitHub Pages, and unknown paths show this page.
	{ path: '404', ...notFoundRoute },
	{ path: '**', ...notFoundRoute },
];
