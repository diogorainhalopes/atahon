import { act, render } from '@testing-library/react-native';
import type { DialogProps } from '@components/ui/Dialog';

const mockCheck = jest.fn();
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/library/downloadSpace', () => ({ checkSpace: (...args: unknown[]) => mockCheck(...args) }));
jest.mock('@utils/downloadNetwork', () => ({ onWifi: async () => true }));
jest.mock('@utils/notificationPermission', () => ({
  needsNotificationPermission: async () => false,
  requestNotificationPermission: jest.fn(),
}));
const mockDialogs = new Map<string, DialogProps>();
jest.mock('@ui', () => ({
  Dialog: (props: DialogProps) => {
    mockDialogs.set(props.title, props);
    return null;
  },
}));

import { useDownloadGuard } from '@components/useDownloadGuard';

const GB = 1024 ** 3;
const wanted = [{ chapterId: 1, mangaId: 1 }];
let guard: ReturnType<typeof useDownloadGuard>['guard'];

function Screen() {
  const downloads = useDownloadGuard();
  guard = downloads.guard;
  return downloads.dialogs;
}
const open = () => [...mockDialogs.values()].find((dialog) => dialog.visible);

beforeEach(() => {
  mockCheck.mockReset();
  mockDialogs.clear();
  render(<Screen />);
});

it('starts right away when there is room', async () => {
  mockCheck.mockResolvedValue(null);
  const start = jest.fn();
  await act(() => guard(wanted, start));
  expect(mockCheck).toHaveBeenCalledWith(wanted);
  expect(start).toHaveBeenCalledTimes(1);
  expect(open()).toBeUndefined();
});

it('asks first when it may go over the limit', async () => {
  mockCheck.mockResolvedValue({ expected: 6 * GB, limit: 5 * GB, deletesRead: false });
  const start = jest.fn();
  await act(() => guard(wanted, start));
  expect(open()?.message).toContain('about 6 GB, and your limit is 5 GB');
  expect(start).not.toHaveBeenCalled();

  await act(async () => open()?.onClose());
  expect(open()).toBeUndefined();
  expect(start).not.toHaveBeenCalled();

  await act(() => guard(wanted, start));
  await act(async () => open()?.confirm.onPress?.());
  expect(start).toHaveBeenCalledTimes(1);
  expect(open()).toBeUndefined();
});

it('still downloads when the space cannot be checked', async () => {
  mockCheck.mockRejectedValue(new Error('no'));
  const start = jest.fn();
  await act(() => guard(wanted, start));
  expect(start).toHaveBeenCalledTimes(1);
});
