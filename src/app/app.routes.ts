import { Routes } from '@angular/router';
import { connectedGuard } from './feature/agent/agent.service';
import { signedInGuard, signedOutGuard } from './feature/auth/auth.guards';

const notFoundRoute = {
	data: { meta: { title: 'Page not found' } },
	loadComponent: () =>
		import('./pages/not-found/not-found.component').then((m) => m.NotFoundComponent),
};

export const routes: Routes = [
	{ path: '', pathMatch: 'full', redirectTo: 'projects' },
	{
		path: 'auth',
		data: { meta: { title: 'Sign in' } },
		canActivate: [signedOutGuard],
		loadComponent: () => import('./pages/auth/auth.component').then((m) => m.AuthComponent),
	},
	{
		// Opened in the system browser by the desktop app to sign in with Google.
		path: 'desktop-auth',
		data: { meta: { title: 'Sign in to the desktop app' } },
		loadComponent: () =>
			import('./pages/desktop-auth/desktop-auth.component').then((m) => m.DesktopAuthComponent),
	},
	{
		path: 'connect',
		data: { meta: { title: 'Connect to an agent' } },
		canActivate: [signedInGuard],
		loadComponent: () =>
			import('./pages/connect/connect.component').then((m) => m.ConnectComponent),
	},
	{
		path: 'projects',
		data: { meta: { title: 'Projects' } },
		canActivate: [signedInGuard, connectedGuard],
		loadComponent: () =>
			import('./pages/projects/projects.component').then((m) => m.ProjectsComponent),
	},
	{
		path: 'session/:id',
		data: { meta: { title: 'Session' } },
		canActivate: [signedInGuard, connectedGuard],
		loadComponent: () =>
			import('./pages/session/session.component').then((m) => m.SessionComponent),
	},
	{
		path: 'profile',
		data: { meta: { title: 'Profile and settings' } },
		canActivate: [signedInGuard],
		loadComponent: () =>
			import('./pages/profile/profile.component').then((m) => m.ProfileComponent),
	},
	// The 0.1 starter's addresses: the sessions list moved into projects.
	{ path: 'sessions', redirectTo: 'projects' },
	{ path: 'sessions/:id', redirectTo: 'session/:id' },
	{ path: '404', ...notFoundRoute },
	{ path: '**', ...notFoundRoute },
];
