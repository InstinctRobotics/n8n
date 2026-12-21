import { folderTablePrefix, pageByNamePrefix } from '../data-table-folder-prefix';

describe('folderTablePrefix', () => {
	it('is off without separator or folder', () => {
		expect(folderTablePrefix('Demo', '')).toBeUndefined();
		expect(folderTablePrefix(null, '__')).toBeUndefined();
	});
	it('joins folder name and separator', () => {
		expect(folderTablePrefix('Demo', '__')).toBe('Demo__');
	});
});

describe('pageByNamePrefix', () => {
	const tables = [
		{ name: 'Demo__a' },
		{ name: 'demo__b' },
		{ name: 'Other__a' },
		{ name: 'xDemo__c' },
	];
	it('keeps prefix matches only, case-insensitive', () => {
		expect(pageByNamePrefix(tables, 'Demo__')).toEqual({
			count: 2,
			data: [{ name: 'Demo__a' }, { name: 'demo__b' }],
		});
	});
	it('applies skip and take after filtering', () => {
		expect(pageByNamePrefix(tables, 'Demo__', 1, 1)).toEqual({
			count: 2,
			data: [{ name: 'demo__b' }],
		});
	});
});
