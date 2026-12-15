import type { RouteLocationNormalized, RouteLocationRaw } from 'vue-router';
import { VIEWS } from '@/app/constants';
import {
	EMBED_FOLDER_QUERY_PARAM,
	EMBED_PROJECT_QUERY_PARAM,
	EMBED_QUERY_PARAM,
	syncEmbedMode,
	type EmbedModeState,
} from '@/app/composables/useEmbedMode';
import { useFoldersStore } from '@/features/core/folders/folders.store';
import type { FolderTreeResponseItem } from '@/features/core/folders/folders.types';
import { useWorkflowsListStore } from '@/app/stores/workflowsList.store';

const EMBED_BYPASS_VIEWS = new Set<string>([
	VIEWS.SIGNIN,
	VIEWS.SIGNUP,
	VIEWS.SIGNOUT,
	VIEWS.SETUP,
	VIEWS.FORGOT_PASSWORD,
	VIEWS.CHANGE_PASSWORD,
	VIEWS.OAUTH_CONSENT,
	VIEWS.SAML_ONBOARDING,
	VIEWS.MFA_VIEW,
	VIEWS.ENTITY_NOT_FOUND,
	VIEWS.ENTITY_UNAUTHORIZED,
]);

const WORKFLOW_SCOPED_VIEWS = new Set<string>([
	VIEWS.WORKFLOW,
	VIEWS.EXECUTION_DEBUG,
	VIEWS.WORKFLOW_EXECUTIONS,
	VIEWS.EXECUTION_HOME,
	VIEWS.EXECUTION_PREVIEW,
	VIEWS.WORKFLOW_HISTORY,
	VIEWS.EVALUATION,
	VIEWS.EVALUATION_EDIT,
	VIEWS.EVALUATION_RUNS_DETAIL,
	VIEWS.EVALUATION_COLLECTION_COMPARE,
]);

function getFirstParam(value: string | string[] | undefined): string | undefined {
	if (Array.isArray(value)) {
		return value[0];
	}
	return value;
}

export function getLockedTargetRoute(embedState: EmbedModeState): RouteLocationRaw {
	const projectId = embedState.lockedProjectId ?? '';
	const query: Record<string, string> = {
		[EMBED_QUERY_PARAM]: '1',
		[EMBED_PROJECT_QUERY_PARAM]: projectId,
		...(embedState.lockedFolderId ? { [EMBED_FOLDER_QUERY_PARAM]: embedState.lockedFolderId } : {}),
	};

	if (embedState.lockedFolderId) {
		return {
			name: VIEWS.PROJECTS_FOLDERS,
			params: {
				projectId,
				folderId: embedState.lockedFolderId,
			},
			query,
		};
	}

	return {
		name: VIEWS.PROJECTS_WORKFLOWS,
		params: {
			projectId,
		},
		query,
	};
}

function treeContainsFolder(items: FolderTreeResponseItem[], targetId: string): boolean {
	return items.some(
		(item) =>
			item.id === targetId || (item.children ? treeContainsFolder(item.children, targetId) : false),
	);
}

async function isFolderDescendantOf(
	projectId: string,
	folderId: string,
	targetAncestorId: string,
): Promise<boolean> {
	if (folderId === targetAncestorId) {
		return true;
	}

	const foldersStore = useFoldersStore();

	const checkCache = (): boolean | null => {
		const visited = new Set<string>();
		let currentId: string | undefined = folderId;
		while (currentId) {
			if (visited.has(currentId)) {
				return false;
			}
			visited.add(currentId);
			const cached = foldersStore.getCachedFolder(currentId);
			if (!cached) {
				return null;
			}
			if (cached.parentFolder === targetAncestorId) {
				return true;
			}
			currentId = cached.parentFolder;
		}
		return false;
	};

	const cachedResult = checkCache();
	if (cachedResult !== null) {
		return cachedResult;
	}

	try {
		const tree = await foldersStore.getFolderPath(projectId, folderId);
		return treeContainsFolder(tree, targetAncestorId) || checkCache() === true;
	} catch {
		return false;
	}
}

/** True when the folder is the locked folder or one of its descendants (or nothing is locked). */
export async function isEmbedFolderAllowed(folderId: string): Promise<boolean> {
	const { isEmbedMode, lockedProjectId, lockedFolderId } = syncEmbedMode();
	if (!isEmbedMode || !lockedProjectId || !lockedFolderId) return true;
	return await isFolderDescendantOf(lockedProjectId, folderId, lockedFolderId);
}

export async function resolveEmbedNavigationGuard(
	to: RouteLocationNormalized,
): Promise<RouteLocationRaw | null> {
	const embedState = syncEmbedMode(to.query);
	if (!embedState.isEmbedMode || !embedState.lockedProjectId) {
		return null;
	}

	const routeName = String(to.name ?? '');
	if (EMBED_BYPASS_VIEWS.has(routeName)) {
		return null;
	}

	const lockedProjectId = embedState.lockedProjectId;
	const lockedFolderId = embedState.lockedFolderId;

	if (to.params.projectId !== undefined) {
		const routeProjectId = getFirstParam(to.params.projectId);
		if (routeProjectId !== lockedProjectId) {
			return getLockedTargetRoute(embedState);
		}

		if (routeName === VIEWS.PROJECT_SETTINGS || routeName === VIEWS.PROJECT_DETAILS) {
			return getLockedTargetRoute(embedState);
		}

		if (routeName === VIEWS.PROJECTS_WORKFLOWS) {
			return lockedFolderId ? getLockedTargetRoute(embedState) : null;
		}

		if (routeName === VIEWS.PROJECTS_FOLDERS) {
			const folderId = getFirstParam(to.params.folderId);
			if (!lockedFolderId) {
				return null;
			}
			if (!folderId) {
				return getLockedTargetRoute(embedState);
			}
			const allowed = await isFolderDescendantOf(lockedProjectId, folderId, lockedFolderId);
			return allowed ? null : getLockedTargetRoute(embedState);
		}

		// Other project-scoped views (credentials, executions, variables, data tables, agents)
		return null;
	}

	if (routeName === VIEWS.NEW_WORKFLOW) {
		const queryProjectId = typeof to.query.projectId === 'string' ? to.query.projectId : undefined;
		if (queryProjectId !== lockedProjectId) {
			return getLockedTargetRoute(embedState);
		}
		return null;
	}

	if (WORKFLOW_SCOPED_VIEWS.has(routeName)) {
		if (routeName === VIEWS.WORKFLOW && to.query.new === 'true') {
			const queryProjectId =
				typeof to.query.projectId === 'string' ? to.query.projectId : undefined;
			if (queryProjectId !== lockedProjectId) {
				return getLockedTargetRoute(embedState);
			}
			return null;
		}

		const workflowId = getFirstParam(to.params.workflowId);
		if (!workflowId) {
			return getLockedTargetRoute(embedState);
		}

		const workflowsListStore = useWorkflowsListStore();
		let workflow = workflowsListStore.getWorkflowById(workflowId);
		if (!workflow?.homeProject?.id) {
			try {
				workflow = await workflowsListStore.fetchWorkflow(workflowId);
			} catch {
				return getLockedTargetRoute(embedState);
			}
		}

		if (!workflow?.homeProject?.id || workflow.homeProject.id !== lockedProjectId) {
			return getLockedTargetRoute(embedState);
		}

		return null;
	}

	// Block home, shared, projects root, settings, templates, resource center, unknown routes
	return getLockedTargetRoute(embedState);
}
