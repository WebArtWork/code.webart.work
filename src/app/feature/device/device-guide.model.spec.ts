import ua from '../../../i18n/ua.json';
import { deviceCommands, GUIDE_AGENTS } from './device-guide.model';

describe('the device guide', () => {
	it('uses sudo for every command on a server and none on a computer', () => {
		for (const { id } of GUIDE_AGENTS) {
			expect(deviceCommands('server', id)!.slice(1).every(({ command }) => command.startsWith('sudo waw-code-device '))).toBe(true);
			expect(deviceCommands('terminal', id)!.some(({ command }) => command.includes('sudo'))).toBe(false);
			expect(deviceCommands('computer', id)).toBeNull();
		}
	});

	it('has every text in Ukrainian', () => {
		const texts = GUIDE_AGENTS.flatMap(({ id, needs, steps }) => [
			needs,
			...steps,
			...(['server', 'terminal'] as const).flatMap((place) => deviceCommands(place, id)!.map(({ label }) => label)),
		]);

		expect([...texts, 'Our local models'].filter((text) => !(text in ua))).toEqual([]);
	});
});
