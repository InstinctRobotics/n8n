import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { VIEWS } from '@/app/constants';
import { useEmbedMode } from '@/app/composables/useEmbedMode';
import { postToParent } from '@/app/composables/useEmbedBridge';
import { getLockedTargetRoute } from '@/app/utils/embedRouterGuard';

/**
 * Back button behaviour inside the embed iframe.
 * - in-iframe history available: go back there
 * - editor without history: ask the parent to handle it (rapt:back)
 * - list without history: go to the locked project/folder list
 */
export function useEmbedBack({ context }: { context: 'editor' | 'list' }) {
	const router = useRouter();
	const route = useRoute();
	const { isEmbedMode, lockedProjectId, lockedFolderId } = useEmbedMode();

	// The list root: the locked folder, else the locked project's workflows, else (nothing
	// locked) the unscoped workflows list. Names/params come from projects.routes.ts.
	const isOnLockedRoot = computed(() => {
		if (lockedFolderId.value) {
			return (
				route.name === VIEWS.PROJECTS_FOLDERS &&
				String(route.params.folderId ?? '') === lockedFolderId.value
			);
		}
		if (lockedProjectId.value) {
			return (
				route.name === VIEWS.PROJECTS_WORKFLOWS &&
				String(route.params.projectId ?? '') === lockedProjectId.value
			);
		}
		return route.name === VIEWS.WORKFLOWS || route.name === VIEWS.PROJECTS_WORKFLOWS;
	});

	const showBack = computed(() => {
		if (!isEmbedMode.value) return false;
		return context === 'editor' ? true : !isOnLockedRoot.value;
	});

	function goBack() {
		const historyState = window.history.state as { back?: string | null } | null;
		if (historyState?.back) {
			router.back();
			return;
		}
		if (context === 'editor') {
			postToParent({ type: 'rapt:back' });
			return;
		}
		void router.push(
			getLockedTargetRoute({
				isEmbedMode: true,
				lockedProjectId: lockedProjectId.value,
				lockedFolderId: lockedFolderId.value,
				parentOrigin: null,
			}),
		);
	}

	return { showBack, goBack };
}
