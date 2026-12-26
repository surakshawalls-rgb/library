import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import {
  ActionPerformed,
  PushNotificationSchema,
  PushNotifications,
  Token,
} from '@capacitor/push-notifications';
import { ToastrService } from 'ngx-toastr';
import { AuthService } from './auth.service';
import { libraryDestination, libraryRoutes } from './library-notification-routes';
import { SupabaseService } from './supabase.service';

export type PushPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

@Injectable({
  providedIn: 'root',
})
export class PushNotificationService {
  private router = inject(Router);
  private authService = inject(AuthService);
  private supabaseService = inject(SupabaseService);
  private toastr = inject(ToastrService);
  private isNative = false;
  private listenersAttached = false;
  private initializedForUserId: string | null = null;

  constructor() {
    try {
      this.isNative = Capacitor.isNativePlatform();
    } catch {
      this.isNative = false;
    }
  }

  /**
   * Initialize push notifications for the signed-in admin or student.
   * Safe to call from both AdminShellComponent and StudentShellComponent.
   */
  async initializePushNotifications(promptUser = false): Promise<PushPermissionState> {
    const user = this.authService.currentUserValue;
    if (!user || !user.profile.notifications) return this.getPermissionState();

    // Native Android / iOS via Capacitor FCM
    if (this.isNative) {
      if (this.initializedForUserId === user.id && !promptUser) {
        return this.getPermissionState();
      }
      try {
        const perm = promptUser
          ? await PushNotifications.requestPermissions()
          : await PushNotifications.checkPermissions();

        if (perm.receive === 'granted') {
          this.addNativeListeners();
          await PushNotifications.register();
          this.initializedForUserId = user.id;
          return 'granted';
        }
        if (perm.receive === 'denied') return 'denied';

        if (!promptUser && this.initializedForUserId !== user.id) {
          const req = await PushNotifications.requestPermissions();
          if (req.receive === 'granted') {
            this.addNativeListeners();
            await PushNotifications.register();
            this.initializedForUserId = user.id;
            return 'granted';
          }
          return req.receive === 'denied' ? 'denied' : 'default';
        }
        return 'default';
      } catch {
        return 'unsupported';
      }
    }

    // Web browser Notification API
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    if (Notification.permission === 'granted') {
      this.initializedForUserId = user.id;
      return 'granted';
    }
    if (promptUser && Notification.permission === 'default') {
      try {
        const result = await Notification.requestPermission();
        if (result === 'granted') {
          this.initializedForUserId = user.id;
          this.toastr.success('Push notifications enabled for this device.');
        }
        return result as PushPermissionState;
      } catch {
        return 'unsupported';
      }
    }
    return Notification.permission as PushPermissionState;
  }

  getPermissionState(): PushPermissionState {
    if (this.isNative) {
      return this.initializedForUserId ? 'granted' : 'default';
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission as PushPermissionState;
  }

  async checkPermissionState(): Promise<PushPermissionState> {
    if (this.isNative) {
      try {
        const perm = await PushNotifications.checkPermissions();
        if (perm.receive === 'granted') return 'granted';
        if (perm.receive === 'denied') return 'denied';
        return 'default';
      } catch {
        return 'unsupported';
      }
    }
    return this.getPermissionState();
  }

  showAlert(title: string, body: string, route?: string): void {
    const toast = this.toastr.info(body, title, { timeOut: 7000 });
    if (route && libraryRoutes.includes(route)) {
      toast.onTap.subscribe(() => {
        void this.router.navigateByUrl(libraryDestination(route));
      });
    }

    if (
      !this.isNative &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        const n = new Notification(title, {
          body,
          icon: '/icon.png',
          badge: '/icon.png',
          tag: 'sl-' + title.slice(0, 24),
        });
        n.onclick = () => {
          window.focus();
          if (route && libraryRoutes.includes(route)) {
            void this.router.navigateByUrl(libraryDestination(route));
          }
          n.close();
        };
      } catch {
        // Ignore browser notification restrictions (e.g. non-secure contexts).
      }
    }
  }

  private addNativeListeners(): void {
    if (this.listenersAttached) return;
    this.listenersAttached = true;

    PushNotifications.addListener('registration', (token: Token) => {
      void this.saveTokenToBackend(token.value);
    });

    PushNotifications.addListener('registrationError', () => {
      // Fail quietly in production UI; user can still use in-app inbox.
    });

    PushNotifications.addListener(
      'pushNotificationReceived',
      (notification: PushNotificationSchema) => {
        const title = notification.title || 'Suraksha Library';
        const body = notification.body || '';
        const route = notification.data?.route;
        this.showAlert(title, body, route);
      }
    );

    PushNotifications.addListener(
      'pushNotificationActionPerformed',
      (notification: ActionPerformed) => {
        const route = notification.notification.data?.route;
        if (route && libraryRoutes.includes(route) && this.authService.hasAccess('library')) {
          void this.router.navigateByUrl(libraryDestination(route));
        }
      }
    );
  }

  private async saveTokenToBackend(token: string): Promise<void> {
    const currentUser = this.authService.currentUserValue;
    if (!currentUser || !this.authService.hasAccess('library')) return;
    try {
      const platform = Capacitor.getPlatform();
      sessionStorage.setItem('sl:push', token);
      await this.supabaseService.supabase.from('user_push_tokens').upsert(
        {
          user_id: currentUser.id,
          fcm_token: token,
          platform,
          device_name: `${platform} Device`,
          is_active: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'fcm_token' }
      );
    } catch {
      // Token registration retries on next launch.
    }
  }

  isPushNotificationAvailable(): boolean {
    return this.isNative || (typeof window !== 'undefined' && 'Notification' in window);
  }
}
