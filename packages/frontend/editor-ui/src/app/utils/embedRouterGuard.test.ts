import { createPinia, setActivePinia } from 'pinia';
import type { RouteLocationNormalized } from 'vue-router';
import { VIEWS } from '@/app/constants';
import { resetEmbedMode } from '@/app/composables/useEmbedMode';
import { resolveEmbedNavigationGuard } from './embedRouterGuard';
import { useWorkflowsListStore } from '@/app/stores/workflowsList.store';
import { useFoldersStore } from '@/features/core/folders/folders.store';
import type { IWorkflowDb } from '@/Interface';

function makeRoute(overrides: Partial<RouteLocationNormalized> = {}): RouteLocationNormalized {
	return {
		name: VIEWS.WORKFLOWS,
		path: '/home/workflows',
		fullPath: '/home/workflows',
		params: {},
		query: {},
		hash: '',
		matched: [],
		meta: {},
		redirectedFrom: undefined,
		...overrides,
	};
}

describe('resolveEmbedNavigationGuard', () => {
	const originalTopDescriptor = Object.getOwnPropertyDescriptor(window, 'top');

	function enableIframe() {
		Object.defineProperty(window, 'top', {
			configurable: true,
			get: () => ({}),
		});
	}

	beforeEach(() => {
		setActivePinia(createPinia());
		sessionStorage.clear();
		resetEmbedMode();
		window.history.replaceState({}, '', '/');
	});

	afterEach(() => {
		vi.restoreAllMocks();
		sessionStorage.clear();
		resetEmbedMode();
		window.history.replaceState({}, '', '/');
		if (originalTopDescriptor) {
			Object.defineProperty(window, 'top', originalTopDescriptor);
		}
	});

	it('should return null when embed mode is inactive', async () => {
		const redirect = await resolveEmbedNavigationGuard(
			makeRoute({ name: VIEWS.WORKFLOWS, path: '/home/workflows' }),
		);

		expect(redirect).toBeNull();
	});

	it('should redirect home, shared, other projects, and settings to the locked folder', async () => {
		enableIframe();
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=proj-1&raptFolder=folder-1');

		const homeRedirect = await resolveEmbedNavigationGuard(
			makeRoute({ name: VIEWS.WORKFLOWS, path: '/home/workflows' }),
		);
		expect(homeRedirect).toEqual({
			name: VIEWS.PROJECTS_FOLDERS,
			params: { projectId: 'proj-1', folderId: 'folder-1' },
			query: { raptEmbed: '1', raptProject: 'proj-1', raptFolder: 'folder-1' },
		});

		const sharedRedirect = await resolveEmbedNavigationGuard(
			makeRoute({ name: VIEWS.SHARED_WORKFLOWS, path: '/shared/workflows' }),
		);
		expect(sharedRedirect).toEqual({
			name: VIEWS.PROJECTS_FOLDERS,
			params: { projectId: 'proj-1', folderId: 'folder-1' },
			query: { raptEmbed: '1', raptProject: 'proj-1', raptFolder: 'folder-1' },
		});

		const otherProjectRedirect = await resolveEmbedNavigationGuard(
			makeRoute({
				name: VIEWS.PROJECTS_WORKFLOWS,
				path: '/projects/proj-2/workflows',
				params: { projectId: 'proj-2' },
			}),
		);
		expect(otherProjectRedirect).toEqual({
			name: VIEWS.PROJECTS_FOLDERS,
			params: { projectId: 'proj-1', folderId: 'folder-1' },
			query: { raptEmbed: '1', raptProject: 'proj-1', raptFolder: 'folder-1' },
		});

		const settingsRedirect = await resolveEmbedNavigationGuard(
			makeRoute({
				name: VIEWS.PROJECT_SETTINGS,
				path: '/projects/proj-1/settings',
				params: { projectId: 'proj-1' },
			}),
		);
		expect(settingsRedirect).toEqual({
			name: VIEWS.PROJECTS_FOLDERS,
			params: { projectId: 'proj-1', folderId: 'folder-1' },
			query: { raptEmbed: '1', raptProject: 'proj-1', raptFolder: 'folder-1' },
		});
	});

	it('should keep redirecting project workflows to the locked folder when the lock only lives in session storage', async () => {
		enableIframe();
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=proj-1&raptFolder=folder-1');
		await resolveEmbedNavigationGuard(
			makeRoute({ name: VIEWS.PROJECTS_CREDENTIALS, params: { projectId: 'proj-1' } }),
		);
		// later navigations carry no embed query and the iframe URL lost it too
		window.history.replaceState({}, '', '/projects/proj-1/workflows');

		const redirect = await resolveEmbedNavigationGuard(
			makeRoute({
				name: VIEWS.PROJECTS_WORKFLOWS,
				path: '/projects/proj-1/workflows',
				params: { projectId: 'proj-1' },
			}),
		);

		expect(redirect).toEqual({
			name: VIEWS.PROJECTS_FOLDERS,
			params: { projectId: 'proj-1', folderId: 'folder-1' },
			query: { raptEmbed: '1', raptProject: 'proj-1', raptFolder: 'folder-1' },
		});
	});

	it('should redirect project root workflows to lockedFolderId when raptFolder is set', async () => {
		enableIframe();
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=proj-1&raptFolder=folder-1');

		const redirect = await resolveEmbedNavigationGuard(
			makeRoute({
				name: VIEWS.PROJECTS_WORKFLOWS,
				path: '/projects/proj-1/workflows',
				params: { projectId: 'proj-1' },
			}),
		);

		expect(redirect).toEqual({
			name: VIEWS.PROJECTS_FOLDERS,
			params: { projectId: 'proj-1', folderId: 'folder-1' },
			query: { raptEmbed: '1', raptProject: 'proj-1', raptFolder: 'folder-1' },
		});
	});

	it('should allow credentials, executions, variables, and the locked folder itself', async () => {
		enableIframe();
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=proj-1&raptFolder=folder-1');

		await expect(
			resolveEmbedNavigationGuard(
				makeRoute({
					name: VIEWS.PROJECTS_FOLDERS,
					params: { projectId: 'proj-1', folderId: 'folder-1' },
				}),
			),
		).resolves.toBeNull();

		await expect(
			resolveEmbedNavigationGuard(
				makeRoute({
					name: VIEWS.PROJECTS_CREDENTIALS,
					params: { projectId: 'proj-1' },
				}),
			),
		).resolves.toBeNull();

		await expect(
			resolveEmbedNavigationGuard(
				makeRoute({
					name: VIEWS.PROJECTS_EXECUTIONS,
					params: { projectId: 'proj-1' },
				}),
			),
		).resolves.toBeNull();

		await expect(
			resolveEmbedNavigationGuard(
				makeRoute({
					name: VIEWS.PROJECTS_VARIABLES,
					params: { projectId: 'proj-1' },
				}),
			),
		).resolves.toBeNull();
	});

	it('should allow descendant folders and block unrelated folders', async () => {
		enableIframe();
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=proj-1&raptFolder=folder-1');

		const foldersStore = useFoldersStore();
		foldersStore.cacheFolders([{ id: 'folder-child', name: 'Child', parentFolder: 'folder-1' }]);

		await expect(
			resolveEmbedNavigationGuard(
				makeRoute({
					name: VIEWS.PROJECTS_FOLDERS,
					params: { projectId: 'proj-1', folderId: 'folder-child' },
				}),
			),
		).resolves.toBeNull();

		vi.spyOn(foldersStore, 'getFolderPath').mockResolvedValue([
			{
				id: 'other-root',
				name: 'Other',
				children: [{ id: 'other-folder', name: 'Other Child', children: [] }],
			},
		]);

		const blocked = await resolveEmbedNavigationGuard(
			makeRoute({
				name: VIEWS.PROJECTS_FOLDERS,
				params: { projectId: 'proj-1', folderId: 'other-folder' },
			}),
		);
		expect(blocked).toEqual({
			name: VIEWS.PROJECTS_FOLDERS,
			params: { projectId: 'proj-1', folderId: 'folder-1' },
			query: { raptEmbed: '1', raptProject: 'proj-1', raptFolder: 'folder-1' },
		});
	});

	it('should allow /workflow/:id inside locked project and block outside or unknown workflows', async () => {
		enableIframe();
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=proj-1&raptFolder=folder-1');

		const workflowsListStore = useWorkflowsListStore();
		vi.spyOn(workflowsListStore, 'fetchWorkflow').mockImplementation(async (id: string) => {
			if (id === 'wf-in') {
				return {
					id: 'wf-in',
					name: 'Inside',
					homeProject: { id: 'proj-1', name: 'P1', type: 'team' },
				} as IWorkflowDb;
			}
			if (id === 'wf-out') {
				return {
					id: 'wf-out',
					name: 'Outside',
					homeProject: { id: 'proj-2', name: 'P2', type: 'team' },
				} as IWorkflowDb;
			}
			throw new Error('Not found');
		});

		await expect(
			resolveEmbedNavigationGuard(
				makeRoute({
					name: VIEWS.WORKFLOW,
					params: { workflowId: 'wf-in' },
				}),
			),
		).resolves.toBeNull();

		const outRedirect = await resolveEmbedNavigationGuard(
			makeRoute({
				name: VIEWS.WORKFLOW,
				params: { workflowId: 'wf-out' },
			}),
		);
		expect(outRedirect).toEqual({
			name: VIEWS.PROJECTS_FOLDERS,
			params: { projectId: 'proj-1', folderId: 'folder-1' },
			query: { raptEmbed: '1', raptProject: 'proj-1', raptFolder: 'folder-1' },
		});

		const errRedirect = await resolveEmbedNavigationGuard(
			makeRoute({
				name: VIEWS.WORKFLOW,
				params: { workflowId: 'wf-unknown' },
			}),
		);
		expect(errRedirect).toEqual({
			name: VIEWS.PROJECTS_FOLDERS,
			params: { projectId: 'proj-1', folderId: 'folder-1' },
			query: { raptEmbed: '1', raptProject: 'proj-1', raptFolder: 'folder-1' },
		});
	});

	it('should allow /workflow/new only when projectId matches lockedProjectId', async () => {
		enableIframe();
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=proj-1');

		await expect(
			resolveEmbedNavigationGuard(
				makeRoute({
					name: VIEWS.NEW_WORKFLOW,
					query: { projectId: 'proj-1' },
				}),
			),
		).resolves.toBeNull();

		const wrongProjectRedirect = await resolveEmbedNavigationGuard(
			makeRoute({
				name: VIEWS.NEW_WORKFLOW,
				query: { projectId: 'proj-2' },
			}),
		);
		expect(wrongProjectRedirect).toEqual({
			name: VIEWS.PROJECTS_WORKFLOWS,
			params: { projectId: 'proj-1' },
			query: { raptEmbed: '1', raptProject: 'proj-1' },
		});
	});
});
