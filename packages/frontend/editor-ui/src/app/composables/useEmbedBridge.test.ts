import { nextTick, ref } from 'vue';
import { setActivePinia } from 'pinia';
import { createTestingPinia } from '@pinia/testing';
import type { Router } from 'vue-router';
import { resetEmbedMode, syncEmbedMode } from '@/app/composables/useEmbedMode';
import {
	flushEmbedSave,
	postToParent,
	registerEmbedFlushHandler,
	resetEmbedBridgeForTests,
	stripEmbedParams,
	useEmbedBridge,
} from '@/app/composables/useEmbedBridge';
import { useUIStore } from '@/app/stores/ui.store';

const PARENT = 'http://parent.test:5173';

function makeRouter(initial: Record<string, unknown>) {
	const afterEachHooks: Array<() => void> = [];
	const currentRoute = ref({
		matched: [{}],
		path: '/workflow/wf-1',
		query: { raptEmbed: '1', raptParent: PARENT, foo: 'bar' },
		hash: '',
		params: { workflowId: 'wf-1' },
		meta: { nodeView: true },
		...initial,
	});
	const router = {
		currentRoute,
		afterEach: (hook: () => void) => afterEachHooks.push(hook),
	} as unknown as Router;
	return { router, currentRoute, afterEachHooks };
}

describe('useEmbedBridge', () => {
	const originalTop = Object.getOwnPropertyDescriptor(window, 'top');
	let postMessage: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		setActivePinia(createTestingPinia({ stubActions: false }));
		sessionStorage.clear();
		resetEmbedMode();
		resetEmbedBridgeForTests();
		Object.defineProperty(window, 'top', { configurable: true, get: () => ({}) });
		window.history.replaceState({}, '', `/?raptEmbed=1&raptParent=${encodeURIComponent(PARENT)}`);
		syncEmbedMode();
		postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {});
	});

	afterEach(() => {
		vi.restoreAllMocks();
		sessionStorage.clear();
		resetEmbedMode();
		resetEmbedBridgeForTests();
		window.history.replaceState({}, '', '/');
		if (originalTop) Object.defineProperty(window, 'top', originalTop);
	});

	it('posts to the parent origin, never to *', () => {
		expect(postToParent({ type: 'rapt:back' })).toBe(true);
		expect(postMessage).toHaveBeenCalledWith({ type: 'rapt:back' }, PARENT);
	});

	it('does not post at all without a parent origin', () => {
		sessionStorage.clear();
		resetEmbedMode();
		window.history.replaceState({}, '', '/?raptEmbed=1');
		syncEmbedMode();

		expect(postToParent({ type: 'rapt:back' })).toBe(false);
		expect(postMessage).not.toHaveBeenCalled();
	});

	it('does not post outside embed mode', () => {
		window.history.replaceState({}, '', '/');
		sessionStorage.clear();
		resetEmbedMode();
		syncEmbedMode();

		expect(postToParent({ type: 'rapt:back' })).toBe(false);
		expect(postMessage).not.toHaveBeenCalled();
	});

	it('strips rapt* params from the path', () => {
		expect(
			stripEmbedParams({
				path: '/workflow/new',
				query: { raptEmbed: '1', raptProject: 'p', projectId: 'p', parentFolderId: 'f' },
				hash: '',
			}),
		).toBe('/workflow/new?projectId=p&parentFolderId=f');
	});

	it('posts rapt:route after every navigation and when the name or save state changes', async () => {
		const { router, afterEachHooks } = makeRouter({});
		const name = ref('My workflow');
		useEmbedBridge({ router, getWorkflowName: () => name.value });

		// initial post
		expect(postMessage).toHaveBeenLastCalledWith(
			{
				type: 'rapt:route',
				path: '/workflow/wf-1?foo=bar',
				title: 'My workflow',
				workflowId: 'wf-1',
				saveState: 'saved',
			},
			PARENT,
		);

		postMessage.mockClear();
		afterEachHooks.forEach((hook) => hook());
		expect(postMessage).toHaveBeenCalledTimes(1);

		postMessage.mockClear();
		name.value = 'Renamed';
		await nextTick();
		expect(postMessage).toHaveBeenLastCalledWith(
			expect.objectContaining({ type: 'rapt:route', title: 'Renamed' }),
			PARENT,
		);

		postMessage.mockClear();
		useUIStore().markStateDirty();
		await nextTick();
		expect(postMessage).toHaveBeenLastCalledWith(
			expect.objectContaining({ type: 'rapt:route', saveState: 'dirty' }),
			PARENT,
		);
	});

	it('sends workflowId null for the list and for /workflow/new', () => {
		const { router } = makeRouter({
			path: '/workflow/new',
			params: {},
			query: { projectId: 'p', raptEmbed: '1' },
		});
		useEmbedBridge({ router, getWorkflowName: () => '' });

		expect(postMessage).toHaveBeenLastCalledWith(
			expect.objectContaining({ workflowId: null, path: '/workflow/new?projectId=p' }),
			PARENT,
		);
	});

	describe('rapt:flush', () => {
		function dispatch(origin: string, data: unknown) {
			window.dispatchEvent(new MessageEvent('message', { origin, data }));
		}

		it('ignores messages from another origin', async () => {
			const { router } = makeRouter({});
			useEmbedBridge({ router, getWorkflowName: () => '' });
			const handler = vi.fn().mockResolvedValue(true);
			registerEmbedFlushHandler(handler);
			postMessage.mockClear();

			dispatch('http://evil.test', { type: 'rapt:flush', requestId: 'r1' });
			await nextTick();

			expect(handler).not.toHaveBeenCalled();
			expect(postMessage).not.toHaveBeenCalled();
		});

		it('saves then replies rapt:flushed with ok true', async () => {
			const { router } = makeRouter({});
			useEmbedBridge({ router, getWorkflowName: () => '' });
			registerEmbedFlushHandler(vi.fn().mockResolvedValue(true));
			postMessage.mockClear();

			dispatch(PARENT, { type: 'rapt:flush', requestId: 'r1' });
			await vi.waitFor(() =>
				expect(postMessage).toHaveBeenCalledWith(
					{ type: 'rapt:flushed', requestId: 'r1', ok: true },
					PARENT,
				),
			);
		});

		it('replies ok false when the save fails', async () => {
			const { router } = makeRouter({});
			useEmbedBridge({ router, getWorkflowName: () => '' });
			registerEmbedFlushHandler(vi.fn().mockResolvedValue(false));
			postMessage.mockClear();

			dispatch(PARENT, { type: 'rapt:flush', requestId: 'r2' });
			await vi.waitFor(() =>
				expect(postMessage).toHaveBeenCalledWith(
					{ type: 'rapt:flushed', requestId: 'r2', ok: false },
					PARENT,
				),
			);
		});

		it('replies ok true immediately when no editor handler is registered', async () => {
			expect(await flushEmbedSave()).toBe(true);
		});
	});
});
