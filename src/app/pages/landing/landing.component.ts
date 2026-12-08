import { NgOptimizedImage } from '@angular/common';
import { Component, afterNextRender, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { isDesktopApp } from '../../feature/auth/desktop-google-auth';
import { WINDOWS_DOWNLOAD_URL } from '../../feature/relay/relay.model';
import { companyProfile } from '../../feature/company/company.data';
import { TrPipe } from '../../shared/translate/tr.pipe';

interface Point {
	icon: string;
	title: string;
	text: string;
}

/** The public landing page, prerendered with its SEO tags. Text is English source, translated. */
@Component({
	imports: [NgOptimizedImage, RouterLink, TrPipe],
	templateUrl: './landing.component.html',
})
export class LandingComponent {
	constructor() {
		afterNextRender(() => this.desktop.set(isDesktopApp()));
	}

	protected readonly company = companyProfile;
	protected readonly downloadUrl = WINDOWS_DOWNLOAD_URL;
	/** Set after the first render, so the prerendered page and the hydrated one match. */
	protected readonly desktop = signal(false);
	protected readonly points: Point[] = [
		{
			icon: 'computer',
			title: 'Your agent, your computer',
			text: 'wawCode runs where your code is: on this computer or on your server. The app only talks to it.',
		},
		{
			icon: 'folder_open',
			title: 'Projects and sessions',
			text: 'The agent keeps your projects and sessions, so every app and the terminal see the same work.',
		},
		{
			icon: 'verified_user',
			title: 'You approve every change',
			text: 'Reading is free; writing files or running commands waits for your Approve. Stop a turn at any time.',
		},
		{
			icon: 'devices',
			title: 'Settings on every device',
			text: 'Sign in with Google: theme, language and your agent addresses follow you. Tokens never leave the device.',
		},
	];
	protected readonly steps: Point[] = [
		{
			icon: 'terminal',
			title: 'Start wawCode',
			text: 'Install @wawjs/waw-code and run waw-code --serve in the folder to work on. It prints its address and a token.',
		},
		{
			icon: 'login',
			title: 'Sign in',
			text: 'Sign in with your Google account.',
		},
		{
			icon: 'forum',
			title: 'Connect and chat',
			text: 'Paste the address and token, pick a project and send a message.',
		},
	];
}
