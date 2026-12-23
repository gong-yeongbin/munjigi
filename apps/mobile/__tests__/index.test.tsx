import { render, screen } from '@testing-library/react-native';
import Index from '@/app/index';

describe('첫 화면', () => {
	it('munjigi를 보여 준다', async () => {
		await render(<Index />);
		expect(screen.getByText('munjigi')).toBeOnTheScreen();
	});
});
