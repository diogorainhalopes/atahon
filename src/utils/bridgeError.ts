/**
 * The bridge writes its messages for readers, but Expo wraps them, as in "Call to function
 * 'ExtensionBridge.callSource' has been rejected.\n→ Caused by: <message>".
 */
export function bridgeErrorMessage(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  return message.split('Caused by:').pop()?.trim() || 'The extension failed without saying why.';
}
