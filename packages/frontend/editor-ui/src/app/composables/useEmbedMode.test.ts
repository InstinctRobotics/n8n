import { resetEmbedMode, syncEmbedMode, useEmbedMode } from './useEmbedMode';

describe('useEmbedMode', () => {
	const originalTopDescriptor = Object.getOwnPropertyDescriptor(window, 'top');

	function setWindowTop(topValue: unknown) {
		Object.defineProperty(window, 'top', {
			configurable: true,
			get: () => topValue,
		});
	}

	beforeEach(() => {
		window.history.replaceState({}, '', '/');
		sessionStorage.clear();
		resetEmbedMode();
		setWindowTop(window);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		sessionStorage.clear();
		if (originalTopDescriptor) {
			Object.defineProperty(window, 'top', originalTopDescriptor);
		}
	});

	it('should remain disabled when top-level even if raptEmbed=1 is in URL', () => {
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=proj-1&raptFolder=folder-1');

		const { isEmbedMode, lockedProjectId, lockedFolderId } = useEmbedMode();

		expect(isEmbedMode.value).toBe(false);
		expect(lockedProjectId.value).toBeNull();
		expect(lockedFolderId.value).toBeNull();
	});

	it('should remain disabled in iframe when raptEmbed=1 is missing and not stored', () => {
		setWindowTop({});
		window.history.replaceState({}, '', '/projects/proj-1/workflows');

		const { isEmbedMode, lockedProjectId, lockedFolderId } = useEmbedMode();

		expect(isEmbedMode.value).toBe(false);
		expect(lockedProjectId.value).toBeNull();
		expect(lockedFolderId.value).toBeNull();
	});

	it('should activate embed mode in iframe with raptEmbed=1 and persist project/folder in sessionStorage', () => {
		setWindowTop({});
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=proj-1&raptFolder=folder-1');

		const { isEmbedMode, lockedProjectId, lockedFolderId } = useEmbedMode();

		expect(isEmbedMode.value).toBe(true);
		expect(lockedProjectId.value).toBe('proj-1');
		expect(lockedFolderId.value).toBe('folder-1');

		// Simulate internal SPA navigation dropping query params
		window.history.replaceState({}, '', '/workflow/wf-123');
		const afterNav = useEmbedMode();
		expect(afterNav.isEmbedMode.value).toBe(true);
		expect(afterNav.lockedProjectId.value).toBe('proj-1');
		expect(afterNav.lockedFolderId.value).toBe('folder-1');
	});

	it('should treat window.top access throwing SecurityError as running inside an iframe', () => {
		Object.defineProperty(window, 'top', {
			configurable: true,
			get: () => {
				throw new DOMException('Blocked cross-origin frame access', 'SecurityError');
			},
		});
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=proj-2');

		const { isEmbedMode, lockedProjectId, lockedFolderId } = useEmbedMode();

		expect(isEmbedMode.value).toBe(true);
		expect(lockedProjectId.value).toBe('proj-2');
		expect(lockedFolderId.value).toBeNull();
	});

	it('should update locked project/folder on new load params and clear stale folder when omitted', () => {
		setWindowTop({});
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=proj-1&raptFolder=folder-1');
		useEmbedMode();

		// Reload with new project and no folder via syncEmbedMode
		const synced = syncEmbedMode({ raptEmbed: '1', raptProject: 'proj-2' });
		expect(synced.isEmbedMode).toBe(true);
		expect(synced.lockedProjectId).toBe('proj-2');
		expect(synced.lockedFolderId).toBeNull();

		// Reload via URL change
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=proj-2');
		const reloaded = useEmbedMode();
		expect(reloaded.isEmbedMode.value).toBe(true);
		expect(reloaded.lockedProjectId.value).toBe('proj-2');
		expect(reloaded.lockedFolderId.value).toBeNull();
	});

	it('should disable and clear stored state when raptEmbed=0 is passed', () => {
		setWindowTop({});
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=proj-1&raptFolder=folder-1');
		useEmbedMode();

		window.history.replaceState({}, '', '/?raptEmbed=0');
		const disabled = useEmbedMode();

		expect(disabled.isEmbedMode.value).toBe(false);
		expect(disabled.lockedProjectId.value).toBeNull();
		expect(disabled.lockedFolderId.value).toBeNull();
	});

	it('should fall back cleanly to URL-only mode when sessionStorage throws', () => {
		setWindowTop({});
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new DOMException('Storage disabled', 'SecurityError');
		});
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new DOMException('Storage disabled', 'SecurityError');
		});
		vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
			throw new DOMException('Storage disabled', 'SecurityError');
		});

		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=proj-3&raptFolder=folder-3');
		const withUrl = useEmbedMode();
		expect(withUrl.isEmbedMode.value).toBe(true);
		expect(withUrl.lockedProjectId.value).toBe('proj-3');
		expect(withUrl.lockedFolderId.value).toBe('folder-3');

		window.history.replaceState({}, '', '/projects/proj-3/workflows');
		const withoutUrl = useEmbedMode();
		expect(withoutUrl.isEmbedMode.value).toBe(false);
		expect(withoutUrl.lockedProjectId.value).toBeNull();
		expect(withoutUrl.lockedFolderId.value).toBeNull();
	});
});
