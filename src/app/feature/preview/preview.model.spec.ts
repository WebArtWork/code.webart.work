import { parsePort, previewUrl } from './preview.model';

describe('parsePort', () => {
	it('reads a port, with spaces or a leading colon', () => {
		expect(parsePort('4200')).toBe(4200);
		expect(parsePort('  4200 ')).toBe(4200);
		expect(parsePort(':3000')).toBe(3000);
	});

	it('refuses what is not a port', () => {
		for (const text of ['', 'abc', '0', '65536', '12.5', '-1', 'http://x:80']) {
			expect(parsePort(text)).toBeNull();
		}
	});
});

describe('previewUrl', () => {
	it('uses the address of this computer on the network', () => {
		expect(previewUrl('192.168.0.102', 4200)).toBe('http://192.168.0.102:4200');
	});

	it('falls back to localhost', () => {
		expect(previewUrl('', 4200)).toBe('http://localhost:4200');
	});
});
