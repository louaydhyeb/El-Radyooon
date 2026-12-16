import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

export type UpdateInfo = {
  status: 'none' | 'available' | 'downloading' | 'downloaded';
  versionCode: number;
};

export type UpdateProgress = {
  status: 'downloading' | 'downloaded' | 'failed';
  /** 0–1 */
  progress: number;
};

type AppUpdateNative = {
  /** Rejects when the app wasn't installed by the Play Store, or the store can't be reached. */
  check: () => Promise<UpdateInfo>;
  /** Opens Google's panel. Resolves with the answer, before the download. */
  start: () => Promise<'accepted' | 'refused' | 'failed'>;
  /** Restarts the app on the downloaded version. */
  complete: () => Promise<void>;
  addListener: (
    eventName: 'onStatus',
    listener: (event: UpdateProgress) => void,
  ) => { remove: () => void };
};

/** null where the Play Store doesn't exist: iPhone, web and Expo Go. */
export const appUpdate =
  Platform.OS === 'android' ? requireOptionalNativeModule<AppUpdateNative>('AppUpdate') : null;
