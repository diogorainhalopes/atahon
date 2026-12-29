import 'react-native-gesture-handler/jestSetup';
import { Trash } from '@icons';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Button, Chip, Dialog, EmptyState, IconButton, ListRow, SearchField, Segmented, Sheet, SwitchRow, Text } from '@ui';

jest.mock('@utils/haptics', () => ({ haptic: jest.fn() }));
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

it('Button runs its action, but not while loading or disabled', async () => {
  const onPress = jest.fn();
  await render(<Button label="Install" onPress={onPress} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Install' }));
  expect(onPress).toHaveBeenCalledTimes(1);

  await screen.rerender(<Button label="Install" onPress={onPress} loading />);
  await fireEvent.press(screen.getByRole('button', { name: 'Install' }));
  await screen.rerender(<Button label="Install" onPress={onPress} disabled />);
  await fireEvent.press(screen.getByRole('button', { name: 'Install' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('IconButton says what it does', async () => {
  const onPress = jest.fn();
  await render(<IconButton icon={Trash} label="Delete all" onPress={onPress} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Delete all' }));
  expect(onPress).toHaveBeenCalled();
});

it('Chip and Segmented report what is chosen', async () => {
  const onChange = jest.fn();
  await render(
    <>
      <Chip label="Unread" selected onPress={jest.fn()} />
      <Segmented
        label="Layout"
        value="grid"
        onChange={onChange}
        options={[
          { label: 'Covers', value: 'grid' },
          { label: 'List', value: 'list' },
        ]}
      />
    </>,
  );
  expect(screen.getByRole('checkbox', { name: 'Unread', checked: true })).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Covers', checked: true })).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'List' }));
  expect(onChange).toHaveBeenCalledWith('list');
});

it('ListRow and EmptyState show their text and run their action', async () => {
  const open = jest.fn();
  const add = jest.fn();
  await render(
    <>
      <ListRow title="Downloads" subtitle="3 chapters" onPress={open} />
      <EmptyState title="No buckets" message="Group your manga." action={{ label: 'New bucket', onPress: add }} />
    </>,
  );
  await fireEvent.press(screen.getByText('Downloads'));
  await fireEvent.press(screen.getByText('New bucket'));
  expect(open).toHaveBeenCalled();
  expect(add).toHaveBeenCalled();
});

it('Dialog asks, and tells confirm from cancel', async () => {
  const onClose = jest.fn();
  const onPress = jest.fn();
  await render(<Dialog visible onClose={onClose} title="Clear history?" confirm={{ label: 'Clear', onPress }} />);
  await fireEvent.press(screen.getByText('Cancel'));
  expect(onClose).toHaveBeenCalled();
  expect(onPress).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Clear'));
  expect(onPress).toHaveBeenCalled();
});

it('Sheet shows its content and closes from outside', async () => {
  const onClose = jest.fn();
  await render(
    <Sheet visible onClose={onClose} title="View">
      <Text>Cover size</Text>
    </Sheet>,
  );
  expect(screen.getByText('Cover size')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalled();
});

it('Escape closes a Dialog and a Sheet', async () => {
  const closeDialog = jest.fn();
  const closeSheet = jest.fn();
  const dialog = await render(
    <Dialog visible onClose={closeDialog} title="Clear history?" confirm={{ label: 'Clear', onPress: jest.fn() }} />,
  );
  await fireEvent(screen.getByTestId('escape-key'), 'escape');
  expect(closeDialog).toHaveBeenCalledTimes(1);
  await dialog.unmount();

  await render(
    <Sheet visible onClose={closeSheet} title="View">
      <Text>Cover size</Text>
    </Sheet>,
  );
  await fireEvent(screen.getByTestId('escape-key'), 'escape');
  expect(closeSheet).toHaveBeenCalledTimes(1);
});

it('SwitchRow turns on and SearchField clears', async () => {
  const onChange = jest.fn();
  const onChangeText = jest.fn();
  await render(
    <>
      <SwitchRow label="Only on Wi-Fi" value={false} onChange={onChange} />
      <SearchField label="Title" value="ferry" onChangeText={onChangeText} />
    </>,
  );
  await fireEvent.press(screen.getByRole('switch', { name: 'Only on Wi-Fi', checked: false }));
  expect(onChange).toHaveBeenCalledWith(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Clear search' }));
  expect(onChangeText).toHaveBeenCalledWith('');
});
