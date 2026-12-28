import { inject, Service, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { readChoices, type ModelChoices } from './choice.utils';
import { DeviceService } from '../device/device.service';
import { type AgentOption, ChoiceService } from './choice.service';

/** The key of the agent that reviews pull requests, beside the ids of projects. */
export const REVIEWER = 'reviewer';

/** Marks a chosen agent of another device; the device id follows. */
const RELAY = 'relay:';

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

	/** What was chosen, also when it is not there now; '' for nothing. */
	chosen(key: string): string {
		return this._chosen()[key] ?? '';
	}

	/** Waits until the accounts of this computer are known: at the start they are not yet. */
	async known(): Promise<void> {
		if (this._device.available) {
			await this._device.find().catch(() => undefined);
		}
	}

	/** The same, but first waits until the accounts of this computer are known: at the start they are not yet. */
	async find(key: string): Promise<AgentOption | undefined> {
		if (this._chosen()[key]) {
			await this.known();
		}

		return this.agent(key);
	}

	/** The id of the other device whose agent was chosen, or ''. */
	remote(key: string): string {
		const chosen = this._chosen()[key] ?? '';

		return chosen.startsWith(RELAY) ? chosen.slice(RELAY.length) : '';
	}

	chooseRemote(key: string, deviceId: string): void {
		this.choose(key, RELAY + deviceId);
	}

	/** Drops a choice that is not needed any more. */
	forget(key: string): void {
		this._save(({ [key]: _gone, ...rest }) => rest);
	}

	choose(key: string, url: string): void {
		this._save((all) => ({ ...all, [key]: url }));
	}

	private _save(change: (all: ModelChoices) => ModelChoices): void {
		this._chosen.update(change);

		try {
			localStorage.setItem(this._key, JSON.stringify(this._chosen()));
		} catch {
			// Private mode: the choice lasts until the page closes.
		}
	}
}
