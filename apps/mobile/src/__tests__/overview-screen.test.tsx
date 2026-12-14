import { render, screen } from '@testing-library/react-native';
import OverviewScreen from '@/app/(tabs)/index';
import { budget, receipt } from './fixtures';

jest.mock('expo-router', () => ({ Link: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-native-gifted-charts', () => ({ PieChart: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));

const today = new Date().toISOString().slice(0, 10);
const mockServices = {
  receipts: [receipt({ purchasedOn: today })],
  budgets: [budget({ category: 'dining', limitMinor: 500 })],
  usage: { plan: 'free', scansUsed: 3, scansLimit: 10 },
  online: false,
  pendingUploads: 1,
  refresh: jest.fn(),
};
jest.mock('@/data/services', () => ({ useServices: () => mockServices }));

describe('Overview screen', () => {
  it('shows the month total, an over-budget category, usage and the offline banner', async () => {
    await render(<OverviewScreen />);
    expect(await screen.findByTestId('month-total')).toHaveTextContent('€12.50');
    expect(screen.getByText('Over budget')).toBeTruthy();
    expect(screen.getByText(/3 of 10 scans used/)).toBeTruthy();
    expect(screen.getByText(/Offline/)).toBeTruthy();
    expect(screen.getByText(/1 uploading/)).toBeTruthy();
  });
});
