import { Capacitor } from '@capacitor/core';

export const studyPreview = !Capacitor.isNativePlatform() &&
  ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
