import { createComponentRenderer } from '@/__tests__/render';
import GoBackButton from './GoBackButton.vue';

const renderComponent = createComponentRenderer(GoBackButton);

describe('GoBackButton', () => {
	it('shows icon and text by default', () => {
		const { getByTestId, getByText } = renderComponent();
		expect(getByTestId('go-back-button').getAttribute('aria-label')).toBe('Go back');
		expect(getByText('Go back').tagName).toBe('DIV');
	});

	it('renders icon only with aria-label and title when iconOnly', () => {
		const { getByTestId, queryByText } = renderComponent({ props: { iconOnly: true } });
		const el = getByTestId('go-back-button');
		expect(el.getAttribute('aria-label')).toBe('Go back');
		expect(el.getAttribute('title')).toBe('Go back');
		expect(queryByText('Go back')).toBeNull();
	});

	it('calls the custom handler on click', async () => {
		const handler = vi.fn();
		const { getByTestId } = renderComponent({ props: { handler, iconOnly: true } });
		getByTestId('go-back-button').click();
		expect(handler).toHaveBeenCalled();
	});
});
