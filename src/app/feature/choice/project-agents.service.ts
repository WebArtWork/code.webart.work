import { inject, Service, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { readChoices } from './choice.utils';
import { DeviceService } from '../device/device.service';
import { type AgentOption, ChoiceService } from './choice.service';

/** The key of the agent that reviews pull requests, beside the ids of projects. */
export const REVIEWER = 'reviewer';

/** Which agent each project's new sessions run on, and which one reviews; remembered on this device. */
@Service()
export class ProjectAgentsService {
	private readonly _choice = inject(ChoiceService);
	private readonly _device = inject(DeviceService);
	private readonly _key = `${environment.appId}.projectAgents`;
	private readonly _chosen = signal(readChoices(this._key));

	/** The chosen agent while it is there; undefined means the connected one. */
	agent(key: string): AgentOption | undefined {
		const url = this._chosen()[key];

		return url ? this._choice.options().find((option) => option.url === url) : undefined;
	}

	/** The same, but first waits until the accounts of this computer are known: at the start they are not yet. */
	async find(key: string): Promise<AgentOption | undefined> {
		if (this._chosen()[key] && this._device.available) {
			await this._device.find().catch(() => undefined);
		}

		return this.agent(key);
	}

	choose(key: string, url: string): void {
		this._chosen.update((all) => ({ ...all, [key]: url }));

		try {
			localStorage.setItem(this._key, JSON.stringify(this._chosen()));
		} catch {
			// Private mode: the choice lasts until the page closes.
		}
	}
}
