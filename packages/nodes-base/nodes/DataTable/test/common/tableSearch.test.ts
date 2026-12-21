import { mock } from 'vitest-mock-extended';
import type { ILoadOptionsFunctions } from 'n8n-workflow';

import { tableSearch } from '../../common/methods';

describe('tableSearch', () => {
	it('lists only tables of the workflow project', async () => {
		const ctx = mock<ILoadOptionsFunctions>();
		const proxy = {
			getProjectId: vi.fn().mockReturnValue('proj-1'),
			getManyAndCount: vi.fn().mockResolvedValue({
				data: [{ id: 't1', name: 'Orders' }],
				count: 1,
			}),
		};
		ctx.helpers = { getDataTableAggregateProxy: vi.fn().mockResolvedValue(proxy) } as any;

		const result = await tableSearch.call(ctx, 'Ord');

		expect(proxy.getManyAndCount).toHaveBeenCalledWith({
			skip: 0,
			take: 100,
			filter: { projectId: 'proj-1', name: 'ord' },
		});
		expect(result.results).toEqual([
			{ name: 'Orders', value: 't1', url: '/projects/proj-1/datatables/t1' },
		]);
	});

	it('filters by project even without a search string', async () => {
		const ctx = mock<ILoadOptionsFunctions>();
		const proxy = {
			getProjectId: vi.fn().mockReturnValue('proj-1'),
			getManyAndCount: vi.fn().mockResolvedValue({ data: [], count: 0 }),
		};
		ctx.helpers = { getDataTableAggregateProxy: vi.fn().mockResolvedValue(proxy) } as any;

		await tableSearch.call(ctx);

		expect(proxy.getManyAndCount).toHaveBeenCalledWith({
			skip: 0,
			take: 100,
			filter: { projectId: 'proj-1' },
		});
	});
});
