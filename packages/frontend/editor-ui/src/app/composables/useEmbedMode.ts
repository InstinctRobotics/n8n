import { computed, ref } from 'vue';
import type { LocationQuery, LocationQueryValue } from 'vue-router';

export const EMBED_QUERY_PARAM = 'raptEmbed';
export const EMBED_PROJECT_QUERY_PARAM = 'raptProject';
export const EMBED_FOLDER_QUERY_PARAM = 'raptFolder';
export const EMBED_PARENT_QUERY_PARAM = 'raptParent';
export const EMBED_PAGE_SIZE = 100;
export const EMBED_ROOT_CLASS = 'rapt-embed';

const EMBED_MODE_STORAGE_KEY = 'n8n.embed.enabled';
const EMBED_PROJECT_STORAGE_KEY = 'n8n.embed.projectId';
const EMBED_FOLDER_STORAGE_KEY = 'n8n.embed.folderId';
const EMBED_PARENT_STORAGE_KEY = 'n8n.embed.parentOrigin';

export type EmbedQuerySource = LocationQuery | URLSearchParams | string;

export interface EmbedModeState {
	isEmbedMode: boolean;
	lockedProjectId: string | null;
	lockedFolderId: string | null;
	parentOrigin: string | null;
}

const isEmbedModeState = ref(false);
const lockedProjectIdState = ref<string | null>(null);
const lockedFolderIdState = ref<string | null>(null);
const parentOriginState = ref<string | null>(null);

/**
 * Checks whether the current window is running inside an iframe.
 * Cross-origin parent access can throw SecurityError, which implies an iframe.
 */
export function isInIframe(): boolean {
	if (typeof window === 'undefined') {
		return false;
	}

	try {
		return window.self !== window.top;
	} catch {
		return true;
	}
}

function safeGetSessionItem(key: string): string | null {
	try {
		if (typeof window === 'undefined') {
			return null;
		}
		return window.sessionStorage.getItem(key);
	} catch {
		return null;
	}
}

function safeSetSessionItem(key: string, value: string): void {
	try {
		if (typeof window === 'undefined') {
			return;
		}
		window.sessionStorage.setItem(key, value);
	} catch {
		// Ignore storage access failures (e.g. sandboxed iframe or private mode)
	}
}

function safeRemoveSessionItem(key: string): void {
	try {
		if (typeof window === 'undefined') {
			return;
		}
		window.sessionStorage.removeItem(key);
	} catch {
		// Ignore storage access failures
	}
}

function normalizeQueryValue(
	value: LocationQueryValue | LocationQueryValue[] | undefined,
): string | undefined {
	if (value === undefined) {
		return undefined;
	}
	if (Array.isArray(value)) {
		const first = value.find((item): item is string => typeof item === 'string');
		return first ?? '';
	}
	return value ?? '';
}

function getQueryParam(source: EmbedQuerySource, key: string): string | undefined {
	if (typeof source === 'string') {
		const params = new URLSearchParams(source);
		return params.has(key) ? (params.get(key) ?? '') : undefined;
	}
	if (source instanceof URLSearchParams) {
		return source.has(key) ? (source.get(key) ?? '') : undefined;
	}
	return normalizeQueryValue(source[key]);
}

function hasEmbedQueryParams(source: EmbedQuerySource): boolean {
	return (
		getQueryParam(source, EMBED_QUERY_PARAM) !== undefined ||
		getQueryParam(source, EMBED_PROJECT_QUERY_PARAM) !== undefined ||
		getQueryParam(source, EMBED_FOLDER_QUERY_PARAM) !== undefined
	);
}

/**
 * Returns the value only if it is a plain origin (scheme://host[:port], no path),
 * so it can be safely used as a postMessage targetOrigin.
 */
export function parseParentOrigin(value: string | null | undefined): string | null {
	if (!value) return null;
	try {
		const origin = new URL(value).origin;
		return origin !== 'null' && origin === value ? origin : null;
	} catch {
		return null;
	}
}

function resolveParentOrigin(urlParent: string | undefined): string | null {
	if (urlParent !== undefined) {
		const parsed = parseParentOrigin(urlParent.trim());
		if (parsed) {
			safeSetSessionItem(EMBED_PARENT_STORAGE_KEY, parsed);
		} else {
			safeRemoveSessionItem(EMBED_PARENT_STORAGE_KEY);
		}
		return parsed;
	}
	return parseParentOrigin(safeGetSessionItem(EMBED_PARENT_STORAGE_KEY));
}

function clearStoredEmbedState(): void {
	safeRemoveSessionItem(EMBED_PARENT_STORAGE_KEY);
	safeRemoveSessionItem(EMBED_MODE_STORAGE_KEY);
	safeRemoveSessionItem(EMBED_PROJECT_STORAGE_KEY);
	safeRemoveSessionItem(EMBED_FOLDER_STORAGE_KEY);
}

function resolveEmbedState(query?: EmbedQuerySource): EmbedModeState {
	if (!isInIframe()) {
		return {
			isEmbedMode: false,
			lockedProjectId: null,
			lockedFolderId: null,
			parentOrigin: null,
		};
	}

	const querySource: EmbedQuerySource =
		query !== undefined && hasEmbedQueryParams(query)
			? query
			: typeof window !== 'undefined'
				? window.location.search
				: '';

	const urlEmbed = getQueryParam(querySource, EMBED_QUERY_PARAM);
	const urlProject = getQueryParam(querySource, EMBED_PROJECT_QUERY_PARAM);
	const urlFolder = getQueryParam(querySource, EMBED_FOLDER_QUERY_PARAM);
	const urlParent = getQueryParam(querySource, EMBED_PARENT_QUERY_PARAM);

	if (urlEmbed === '0') {
		clearStoredEmbedState();
		return {
			isEmbedMode: false,
			lockedProjectId: null,
			lockedFolderId: null,
			parentOrigin: null,
		};
	}

	if (urlEmbed === '1') {
		safeSetSessionItem(EMBED_MODE_STORAGE_KEY, '1');

		const lockedProjectId = urlProject && urlProject.trim().length > 0 ? urlProject.trim() : null;
		if (lockedProjectId) {
			safeSetSessionItem(EMBED_PROJECT_STORAGE_KEY, lockedProjectId);
		} else {
			safeRemoveSessionItem(EMBED_PROJECT_STORAGE_KEY);
		}

		const lockedFolderId = urlFolder && urlFolder.trim().length > 0 ? urlFolder.trim() : null;
		if (lockedFolderId) {
			safeSetSessionItem(EMBED_FOLDER_STORAGE_KEY, lockedFolderId);
		} else {
			safeRemoveSessionItem(EMBED_FOLDER_STORAGE_KEY);
		}

		return {
			isEmbedMode: true,
			lockedProjectId,
			lockedFolderId,
			parentOrigin: resolveParentOrigin(urlParent),
		};
	}

	const storedEmbed = safeGetSessionItem(EMBED_MODE_STORAGE_KEY);
	if (storedEmbed !== '1') {
		return {
			isEmbedMode: false,
			lockedProjectId: null,
			lockedFolderId: null,
			parentOrigin: null,
		};
	}

	let lockedProjectId: string | null;
	let lockedFolderId: string | null;

	if (urlProject !== undefined) {
		lockedProjectId = urlProject.trim().length > 0 ? urlProject.trim() : null;
		if (lockedProjectId) {
			safeSetSessionItem(EMBED_PROJECT_STORAGE_KEY, lockedProjectId);
		} else {
			safeRemoveSessionItem(EMBED_PROJECT_STORAGE_KEY);
		}

		lockedFolderId = urlFolder && urlFolder.trim().length > 0 ? urlFolder.trim() : null;
		if (lockedFolderId) {
			safeSetSessionItem(EMBED_FOLDER_STORAGE_KEY, lockedFolderId);
		} else {
			safeRemoveSessionItem(EMBED_FOLDER_STORAGE_KEY);
		}
	} else {
		const storedProject = safeGetSessionItem(EMBED_PROJECT_STORAGE_KEY);
		lockedProjectId =
			storedProject && storedProject.trim().length > 0 ? storedProject.trim() : null;

		if (urlFolder !== undefined) {
			lockedFolderId = urlFolder.trim().length > 0 ? urlFolder.trim() : null;
			if (lockedFolderId) {
				safeSetSessionItem(EMBED_FOLDER_STORAGE_KEY, lockedFolderId);
			} else {
				safeRemoveSessionItem(EMBED_FOLDER_STORAGE_KEY);
			}
		} else {
			const storedFolder = safeGetSessionItem(EMBED_FOLDER_STORAGE_KEY);
			lockedFolderId = storedFolder && storedFolder.trim().length > 0 ? storedFolder.trim() : null;
		}
	}

	return {
		isEmbedMode: true,
		lockedProjectId,
		lockedFolderId,
		parentOrigin: resolveParentOrigin(urlParent),
	};
}

function syncEmbedRootClass(enabled: boolean): void {
	if (typeof document === 'undefined' || !document.body) {
		return;
	}
	document.body.classList.toggle(EMBED_ROOT_CLASS, enabled);
}

export function syncEmbedMode(query?: EmbedQuerySource): EmbedModeState {
	const state = resolveEmbedState(query);
	isEmbedModeState.value = state.isEmbedMode;
	lockedProjectIdState.value = state.lockedProjectId;
	lockedFolderIdState.value = state.lockedFolderId;
	parentOriginState.value = state.parentOrigin;
	syncEmbedRootClass(state.isEmbedMode);
	return state;
}

export function getEmbedState(query?: EmbedQuerySource): EmbedModeState {
	return resolveEmbedState(query);
}

export function resetEmbedMode(): void {
	clearStoredEmbedState();
	isEmbedModeState.value = false;
	lockedProjectIdState.value = null;
	lockedFolderIdState.value = null;
	parentOriginState.value = null;
	syncEmbedRootClass(false);
}

export function useEmbedMode() {
	syncEmbedMode();

	return {
		isEmbedMode: computed(() => isEmbedModeState.value),
		lockedProjectId: computed(() => lockedProjectIdState.value),
		lockedFolderId: computed(() => lockedFolderIdState.value),
		parentOrigin: computed(() => parentOriginState.value),
		syncEmbedMode,
	};
}
