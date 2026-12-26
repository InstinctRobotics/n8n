import { computed, getCurrentScope, onScopeDispose, watch } from 'vue';
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router';
import { useEmbedMode, isInIframe } from '@/app/composables/useEmbedMode';
import { useUIStore } from '@/app/stores/ui.store';
import { useWorkflowSaveStore } from '@/app/stores/workflowSave.store';
import { useFoldersStore } from '@/features/core/folders/folders.store';

/**
 * Message contract between the RAPT UI (parent window) and n8n running in an iframe.
 * Everything here is a no-op unless embed mode is active and the parent origin is known.
 */
export type EmbedSaveState = 'saved' | 'dirty' | 'saving' | 'error';

export type EmbedOutgoingMessage =
	| {
			type: 'rapt:route';
			path: string;
			title: string;
			workflowId: string | null;
			saveState: EmbedSaveState | null;
	  }
	| { type: 'rapt:openWorkflow'; workflowId: string; title: string }
	| { type: 'rapt:openWorkflow'; new: true }
	| { type: 'rapt:back' }
	| { type: 'rapt:flushed'; requestId: unknown; ok: boolean };

const EMBED_PARAM_PREFIX = 'rapt';

/** Posts to the parent window. Never uses '*': without a validated parent origin it does nothing. */
export function postToParent(message: EmbedOutgoingMessage): boolean {
	const { isEmbedMode, parentOrigin } = useEmbedMode();
	if (!isEmbedMode.value || !parentOrigin.value || !isInIframe()) {
		return false;
	}
	try {
		window.parent.postMessage(message, parentOrigin.value);
		return true;
	} catch {
		return false;
	}
}

/** Router fullPath without the rapt* embed query params. */
export function stripEmbedParams(
	route: Pick<RouteLocationNormalizedLoaded, 'path' | 'query' | 'hash'>,
) {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(route.query)) {
		if (key.startsWith(EMBED_PARAM_PREFIX)) continue;
		for (const item of Array.isArray(value) ? value : [value]) {
			if (item === null || item === undefined) {
				params.append(key, '');
			} else {
				params.append(key, item);
			}
		}
	}
	const search = params.toString();
	return `${route.path}${search ? `?${search}` : ''}${route.hash ?? ''}`;
}

type SaveFn = () => Promise<boolean>;

let flushHandler: SaveFn | null = null;

/**
 * Registers the function that saves the current workflow (set by the canvas view).
 * Returns an unregister function.
 */
export function registerEmbedFlushHandler(handler: SaveFn): () => void {
	flushHandler = handler;
	return () => {
		if (flushHandler === handler) flushHandler = null;
	};
}

/** Saves pending changes if any. Resolves true when clean or saved, false on failure. */
export async function flushEmbedSave(): Promise<boolean> {
	if (!flushHandler) return true;
	try {
		return await flushHandler();
	} catch {
		return false;
	}
}

export function useEmbedSaveState() {
	const uiStore = useUIStore();
	const saveStore = useWorkflowSaveStore();

	return computed<EmbedSaveState>(() => {
		if (saveStore.pendingSave) return 'saving';
		if (saveStore.isRetrying || saveStore.lastError !== null) return 'error';
		if (uiStore.stateIsDirty) return 'dirty';
		return 'saved';
	});
}

function getRouteWorkflowId(route: Pick<RouteLocationNormalizedLoaded, 'params'>): string | null {
	const raw = route.params.workflowId;
	const id = Array.isArray(raw) ? raw[0] : raw;
	return id && id !== 'new' ? id : null;
}

let installed = false;

/** Test helper. */
export function resetEmbedBridgeForTests() {
	installed = false;
	flushHandler = null;
}

/**
 * Installs the bridge once, at app start, only in embed mode.
 * `getWorkflowName` returns the name of the workflow currently loaded in the editor.
 */
export function useEmbedBridge({
	router,
	getWorkflowName,
}: {
	router: Router;
	getWorkflowName: () => string | undefined;
}) {
	const { isEmbedMode, lockedFolderId } = useEmbedMode();
	if (installed || !isEmbedMode.value) return;
	installed = true;

	const foldersStore = useFoldersStore();
	const saveState = useEmbedSaveState();

	function buildMessage(route: RouteLocationNormalizedLoaded): EmbedOutgoingMessage {
		const inEditor = Boolean(route.meta?.nodeView);
		const workflowId = getRouteWorkflowId(route);
		const folderName = lockedFolderId.value
			? foldersStore.getCachedFolder(lockedFolderId.value)?.name
			: undefined;

		return {
			type: 'rapt:route',
			path: stripEmbedParams(route),
			title: inEditor ? (getWorkflowName() ?? '') : (folderName ?? ''),
			workflowId,
			saveState: inEditor ? saveState.value : null,
		};
	}

	let lastKey = '';
	function post(force: boolean) {
		if (router.currentRoute.value.matched.length === 0) return;
		const message = buildMessage(router.currentRoute.value);
		const key = JSON.stringify(message);
		if (!force && key === lastKey) return;
		lastKey = key;
		postToParent(message);
	}

	router.afterEach(() => post(true));

	// Rename, save-state changes and everything else that changes the message
	watch(
		() => JSON.stringify(buildMessage(router.currentRoute.value)),
		() => post(false),
	);

	function onMessage(event: MessageEvent) {
		const { parentOrigin } = useEmbedMode();
		if (!parentOrigin.value || event.origin !== parentOrigin.value) return;
		const data: unknown = event.data;
		if (!data || typeof data !== 'object') return;
		const { type, requestId } = data as { type?: unknown; requestId?: unknown };
		if (type !== 'rapt:flush') return;

		void flushEmbedSave().then((ok) => {
			postToParent({ type: 'rapt:flushed', requestId, ok });
		});
	}

	window.addEventListener('message', onMessage);
	if (getCurrentScope()) {
		onScopeDispose(() => {
			window.removeEventListener('message', onMessage);
			installed = false;
		});
	}

	post(true);
}
