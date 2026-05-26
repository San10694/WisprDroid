import { NativeModules, Platform } from 'react-native';

/**
 * Thin TypeScript wrapper around the Android `KeyboardSetup` native module
 * (see `android/app/src/main/java/com/anonymous/sampleexpoapp/wispr/KeyboardSetupModule.kt`).
 *
 * All methods are no-ops on non-Android platforms so the RN UI can be developed
 * without crashing during web/JS preview.
 */

export type WisprConfig = {
  server_url: string;
  language: string;
  dev_overlay: boolean;
  auto_send_on_final: boolean;
};

type NativeShape = {
  isKeyboardEnabled: () => Promise<boolean>;
  isKeyboardCurrent: () => Promise<boolean>;
  openImeSettings: () => void;
  showImePicker: () => void;
  setConfig: (config: Partial<WisprConfig>) => Promise<null>;
  getConfig: () => Promise<WisprConfig>;
};

const native = NativeModules.KeyboardSetup as NativeShape | undefined;

const stub: NativeShape = {
  isKeyboardEnabled: async () => false,
  isKeyboardCurrent: async () => false,
  openImeSettings: () => undefined,
  showImePicker: () => undefined,
  setConfig: async () => null,
  getConfig: async () => ({
    server_url: 'ws://10.0.2.2:8787/v1/stream',
    language: 'en-US',
    dev_overlay: false,
    auto_send_on_final: false,
  }),
};

const impl: NativeShape =
  Platform.OS === 'android' && native ? native : stub;

export const KeyboardSetup = {
  isKeyboardEnabled(): Promise<boolean> {
    return impl.isKeyboardEnabled();
  },
  isKeyboardCurrent(): Promise<boolean> {
    return impl.isKeyboardCurrent();
  },
  openImeSettings(): void {
    impl.openImeSettings();
  },
  showImePicker(): void {
    impl.showImePicker();
  },
  async setConfig(config: Partial<WisprConfig>): Promise<void> {
    await impl.setConfig(config);
  },
  getConfig(): Promise<WisprConfig> {
    return impl.getConfig();
  },
  isSupported(): boolean {
    return Platform.OS === 'android' && Boolean(native);
  },
};
