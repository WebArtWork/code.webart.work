import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * The public pages are prerendered with their SEO tags; everything behind the sign-in renders in the
 * browser only (it needs Firebase, this device's storage and the agent), from index.csr.html.
 */
export const serverRoutes: ServerRoute[] = [
	{ path: '', renderMode: RenderMode.Prerender },
	{ path: 'auth', renderMode: RenderMode.Prerender },
	{ path: 'desktop-auth', renderMode: RenderMode.Prerender },
	{ path: 'link-device', renderMode: RenderMode.Prerender },
	{ path: '404', renderMode: RenderMode.Prerender },
	{ path: '**', renderMode: RenderMode.Client },
];
