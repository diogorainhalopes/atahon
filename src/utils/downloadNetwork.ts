import * as Network from 'expo-network';
import { useSettingsStore } from '@stores/settingsStore';

export async function onWifi(): Promise<boolean> {
  const { type } = await Network.getNetworkStateAsync();
  return type === Network.NetworkStateType.WIFI || type === Network.NetworkStateType.ETHERNET;
}

export async function online(): Promise<boolean> {
  const { isConnected, isInternetReachable } = await Network.getNetworkStateAsync();
  return isConnected !== false && isInternetReachable !== false;
}

/** False while "Wi-Fi Only" is on and the phone is on something else. */
export async function downloadsAllowed(): Promise<boolean> {
  return !useSettingsStore.getState().downloadOnWifiOnly || onWifi();
}

let waiting = false;

/** Calls `resume` once, when Wi-Fi is back or "Wi-Fi Only" is turned off. */
export function whenDownloadsAllowed(resume: () => void): void {
  if (waiting) return;
  waiting = true;

  const check = async () => {
    if (!waiting || !(await downloadsAllowed()) || !waiting) return;
    waiting = false;
    network.remove();
    unsubscribe();
    resume();
  };
  const network = Network.addNetworkStateListener(check);
  const unsubscribe = useSettingsStore.subscribe(check);
  check(); // the network may have changed since the caller looked
}
