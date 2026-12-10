import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Small on-device preferences (AsyncStorage; localStorage in the web app).
 * One shared value per key, so every screen using it updates together.
 */
const KEY = 'life.hideBalances';
let hideBalances = false;
const listeners = new Set<() => void>();

// Load the saved choice once at start-up (shown until it arrives, a moment at most).
void AsyncStorage.getItem(KEY).then((v) => {
  if (v === '1') {
    hideBalances = true;
    listeners.forEach((l) => l());
  }
});

function setHideBalances(value: boolean) {
  hideBalances = value;
  listeners.forEach((l) => l());
  void AsyncStorage.setItem(KEY, value ? '1' : '0');
}

/** Hide account balances (Money tab and Accounts screen). Remembered on this device. */
export function useHideBalances(): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => hideBalances,
    () => false,
  );
  return [value, setHideBalances];
}
