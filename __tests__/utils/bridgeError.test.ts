import { bridgeErrorMessage } from '@utils/bridgeError';

describe('bridgeErrorMessage', () => {
  it('keeps only the message the bridge wrote', () => {
    const e = new Error(
      "Call to function 'ExtensionBridge.callSource' has been rejected.\n→ Caused by: The source no longer has this page. (HTTP 404)",
    );
    expect(bridgeErrorMessage(e)).toBe('The source no longer has this page. (HTTP 404)');
  });

  it('leaves other errors as they are', () => {
    expect(bridgeErrorMessage(new Error('ExtensionBridge native module is not available'))).toBe(
      'ExtensionBridge native module is not available',
    );
    expect(bridgeErrorMessage('offline')).toBe('offline');
  });

  it('never returns an empty message', () => {
    expect(bridgeErrorMessage(new Error('has been rejected.\n→ Caused by: '))).toBe(
      'The extension failed without saying why.',
    );
  });
});
