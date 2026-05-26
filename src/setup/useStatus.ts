import { useCallback, useEffect, useState } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';

import { KeyboardSetup, type WisprConfig } from '@/native/KeyboardSetup';

export type StatusFlags = {
  micGranted: boolean;
  keyboardEnabled: boolean;
  keyboardCurrent: boolean;
  config: WisprConfig | null;
  refreshing: boolean;
};

export function useStatus(): StatusFlags & { refresh: () => Promise<void> } {
  const [state, setState] = useState<StatusFlags>({
    micGranted: false,
    keyboardEnabled: false,
    keyboardCurrent: false,
    config: null,
    refreshing: false,
  });

  const refresh = useCallback(async () => {
    setState((s) => ({ ...s, refreshing: true }));
    try {
      const [micGranted, keyboardEnabled, keyboardCurrent, config] =
        await Promise.all([
          checkMicPermission(),
          KeyboardSetup.isKeyboardEnabled().catch(() => false),
          KeyboardSetup.isKeyboardCurrent().catch(() => false),
          KeyboardSetup.getConfig().catch(() => null),
        ]);
      setState({
        micGranted,
        keyboardEnabled,
        keyboardCurrent,
        config,
        refreshing: false,
      });
    } catch {
      setState((s) => ({ ...s, refreshing: false }));
    }
  }, []);

  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  return { ...state, refresh };
}

async function checkMicPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  return PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
  );
}

export async function requestMicPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    {
      title: 'Microphone access',
      message:
        'WisprDroid needs the microphone to capture your speech for transcription.',
      buttonPositive: 'Allow',
      buttonNegative: 'Not now',
    },
  );
  return result === PermissionsAndroid.RESULTS.GRANTED;
}
