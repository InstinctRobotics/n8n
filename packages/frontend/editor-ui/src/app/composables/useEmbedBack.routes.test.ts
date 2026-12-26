import { reactive } from 'vue';
import router from '@/app/router';
import { VIEWS } from '@/app/constants';
import { resetEmbedMode, syncEmbedMode } from '@/app/composables/useEmbedMode';
import { useEmbedBack } from '@/app/composables/useEmbedBack';

const route = reactive<{ name: string; params: Record<string, string> }>({ name: '', params: {} });

vi.mock('vue-router', async (importOriginal) => ({
	...(await importOriginal<typeof import('vue-router')>()),
	useRoute: () => route,
}));

describe('useEmbedBack with the real route definitions', () => {
	const originalTop = Object.getOwnPropertyDescriptor(window, 'top');

	beforeEach(() => {
		sessionStorage.clear();
		resetEmbedMode();
		Object.defineProperty(window, 'top', { configurable: true, get: () => ({}) });
	});

	afterEach(() => {
		sessionStorage.clear();
		resetEmbedMode();
		window.history.replaceState({}, '', '/');
		if (originalTop) Object.defineProperty(window, 'top', originalTop);
	});

	function useResolved(path: string) {
		const resolved = router.resolve(path);
		route.name = String(resolved.name);
		route.params = resolved.params as Record<string, string>;
		return resolved;
	}

	it('hides back on the locked folder root, shows it in a subfolder', () => {
		window.history.replaceState({}, '', '/?raptEmbed=1&raptProject=p1&raptFolder=f1');
		syncEmbedMode();

		expect(useResolved('/projects/p1/folders/f1/workflows').name).toBe(VIEWS.PROJECTS_FOLDERS);
		expect(useEmbedBack({ context: 'list' }).showBack.value).toBe(false);

		useResolved('/projects/p1/folders/sub/workflows');
		expect(useEmbedBack({ context: 'list' }).showBack.value).toBe(true);
	});

	it('hides back on the unscoped /home/workflows list', () => {
		window.history.replaceState({}, '', '/home/workflows?raptEmbed=1');
		syncEmbedMode();

		expect(useResolved('/home/workflows').name).toBe(VIEWS.WORKFLOWS);
		expect(useEmbedBack({ context: 'list' }).showBack.value).toBe(false);
	});
});
