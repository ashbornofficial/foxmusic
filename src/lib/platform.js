import { Capacitor } from '@capacitor/core';

/** True inside the Android (Capacitor) app. */
export const isAndroid = (() => {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
})();

/** Phone layout: the Android app, or a browser opened with ?mobile=1 (handy for testing the phone UI on a PC). */
export const isMobile =
  isAndroid || (typeof location !== 'undefined' && /[?&]mobile=1/.test(location.search));
