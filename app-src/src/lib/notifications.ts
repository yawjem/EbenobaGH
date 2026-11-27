// Push notifications only work in a real build of the app (development build or Play Store build).
// Expo Go cannot receive remote push on Android and is missing native modules the notifications package needs,
// and merely importing the package there crashes the whole app. So we load it lazily, and never inside Expo Go.
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { requireOptionalNativeModule } from 'expo-modules-core';

export const inExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient || (Constants as any).appOwnership === 'expo';

// The notifications package needs these native pieces. If they are not in this build (Expo Go, or a build made
// before they were added), we do not even try to load it, so nothing crashes or logs errors.
const nativePartsPresent = () => {
  try { return !!requireOptionalNativeModule('ExpoApplication') && !!requireOptionalNativeModule('ExpoPushTokenManager'); }
  catch { return false; }
};

type NotificationsModule = typeof import('expo-notifications');
let cached: NotificationsModule | null = null;
let tried = false;

export function getNotifications(): NotificationsModule | null {
  if (inExpoGo) return null;
  if (tried) return cached;
  tried = true;
  if (!nativePartsPresent()) return null;
  try {
    cached = require('expo-notifications') as NotificationsModule;
    cached.setNotificationHandler({
      handleNotification: async () =>
        ({ shouldShowAlert: true, shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false } as any),
    });
  } catch (e) {
    console.warn('Notifications are unavailable in this build:', e);
    cached = null;
  }
  return cached;
}
