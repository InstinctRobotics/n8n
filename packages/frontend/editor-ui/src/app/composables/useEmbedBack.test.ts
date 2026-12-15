import { reactive } from 'vue';
import { VIEWS } from '@/app/constants';
import { resetEmbedMode, syncEmbedMode } from '@/app/composables/useEmbedMode';
import { useEmbedBack } from '@/app/composables/useEmbedBack';

const push = vi.fn();
const back = vi.fn();
const postToParent = vi.hoisted(() => vi.fn());
const route = reactive<{ name: string; params: Record<string, string> }>({
	name: VIEWS.PROJECTS_FOLDERS,
	params: { projectId: 'p1', folderId: 'f1' },
});

vi.mock('vue-router', () => ({
	useRouter: () => ({ push, back }),
	useRoute: () => route,
}));

vi.mock('@/app/composables/useEmbedBridge', () => ({ postToParent }));

describe('useEmbedBack', () => {
	const originalTop = Object.getOwnPropertyDescriptor(window, 'top');

	beforeEach(() => {
		vi.clearAllMocks();
		sessionStorage.clear();
		resetEmbedMode();
		Object.defineProperty(window, 'top', { configurable: true, get: () => ({}) });
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=p1&raptFolder=f1');
		syncEmbedMode();
		route.name = VIEWS.PROJECTS_FOLDERS;
		route.params = { projectId: 'p1', folderId: 'f1' };
	});

	afterEach(() => {
		sessionStorage.clear();
		resetEmbedMode();
		window.history.replaceState({}, '', '/');
		if (originalTop) Object.defineProperty(window, 'top', originalTop);
	});

	it('uses router.back() when the iframe has history', () => {
		window.history.replaceState({ back: '/previous' }, '');
		useEmbedBack({ context: 'editor' }).goBack();

		expect(back).toHaveBeenCalled();
		expect(postToParent).not.toHaveBeenCalled();
	});

	it('posts rapt:back from the editor when there is no history', () => {
		window.history.replaceState({ back: null }, '');
		useEmbedBack({ context: 'editor' }).goBack();

		expect(postToParent).toHaveBeenCalledWith({ type: 'rapt:back' });
		expect(back).not.toHaveBeenCalled();
	});

	it('goes to the locked folder from the list when there is no history', () => {
		window.history.replaceState({ back: null }, '');
		route.params = { projectId: 'p1', folderId: 'sub' };
		useEmbedBack({ context: 'list' }).goBack();

		expect(push).toHaveBeenCalledWith(
			expect.objectContaining({
				name: VIEWS.PROJECTS_FOLDERS,
				params: { projectId: 'p1', folderId: 'f1' },
			}),
		);
	});

	it('is hidden on the locked folder root list, shown in subfolders and in the editor', () => {
		expect(useEmbedBack({ context: 'list' }).showBack.value).toBe(false);
		route.params = { projectId: 'p1', folderId: 'sub' };
		expect(useEmbedBack({ context: 'list' }).showBack.value).toBe(true);
		expect(useEmbedBack({ context: 'editor' }).showBack.value).toBe(true);
	});

	it('is hidden on the locked project root when only a project is locked', () => {
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=p1');
		sessionStorage.clear();
		syncEmbedMode();
		route.name = VIEWS.PROJECTS_WORKFLOWS;
		route.params = { projectId: 'p1' };
		expect(useEmbedBack({ context: 'list' }).showBack.value).toBe(false);

		route.name = VIEWS.PROJECTS_CREDENTIALS;
		expect(useEmbedBack({ context: 'list' }).showBack.value).toBe(true);
	});

	it('is hidden on the unscoped workflows list when nothing is locked', () => {
		window.history.replaceState({}, '', '/home/workflows?raptEmbed=1');
		sessionStorage.clear();
		syncEmbedMode();
		route.name = VIEWS.WORKFLOWS;
		route.params = {};
		expect(useEmbedBack({ context: 'list' }).showBack.value).toBe(false);
	});

	it('is never shown outside embed mode', () => {
		resetEmbedMode();
		window.history.replaceState({}, '', '/');
		sessionStorage.clear();
		syncEmbedMode();
		expect(useEmbedBack({ context: 'editor' }).showBack.value).toBe(false);
	});
});
