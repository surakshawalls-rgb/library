import { Component, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription } from 'rxjs';
import { LibFooterComponent } from '../components/lib-footer/lib-footer.component';
import { AuthService, profileCompletion } from '../services/auth.service';
import { NoticeService } from '../services/notice.service';
import { NotificationService } from '../services/notification.service';
import { PushNotificationService, PushPermissionState } from '../services/push-notification.service';

@Component({
  standalone: true,
  selector: 'sl-workspace',
  imports: [CommonModule, RouterLink, RouterLinkActive, LibFooterComponent],
  styleUrls: ['./shell.css'],
  template: ` <div
    class="workspace"
    *ngIf="auth.currentUser$ | async as user"
    [class.admin]="admin"
    [attr.data-theme]="user.profile.theme"
  >
    <header>
      <a class="brand" [routerLink]="admin ? '/admin/dashboard' : '/student/home'">
        <img src="/icon.png" alt="" /><span
          >Suraksha Library<small>{{ admin ? 'Administration' : 'Student dashboard' }}</small></span
        >
      </a>
      <a
        *ngIf="!setup"
        class="bell"
        [routerLink]="base + 'notifications'"
        aria-label="Notifications"
      >
        <span class="material-icons">notifications_none</span
        ><b *ngIf="count && user.profile.notifications">{{ count }}</b>
      </a>
      <details #account>
        <summary aria-label="Account menu">
          <span
            class="avatar-ring"
            [ngClass]="'tier-' + completion(user.profile).tier"
            [style.--pct]="completion(user.profile).percent"
            [title]="'Profile ' + completion(user.profile).percent + '% · ' + completion(user.profile).label"
          >
            <img *ngIf="user.profile.photo; else initials" [src]="user.profile.photo" alt="" />
            <ng-template #initials
              ><strong>{{ user.full_name.slice(0, 1) | uppercase }}</strong></ng-template
            >
            <span class="king-crown" *ngIf="completion(user.profile).tier === 'king'" aria-label="Complete profile">👑</span>
          </span>
          <span class="name">{{ user.full_name }}</span
          ><i class="material-icons">expand_more</i>
        </summary>
        <div class="menu">
          <strong>{{ user.full_name }}</strong
          ><small>{{ user.email }}</small>
          <a
            (click)="account.open = false"
            [routerLink]="setup ? '/student/onboarding' : base + (admin ? 'settings' : 'profile')"
            >Profile &amp; theme</a
          >
          <button (click)="account.open = false; auth.logout()">Sign out</button>
        </div>
      </details>
    </header>
    <div class="body">
      <nav *ngIf="!setup" aria-label="Workspace">
        <a
          *ngFor="let item of links"
          [routerLink]="base + item[0]"
          routerLinkActive="selected"
          ariaCurrentWhenActive="page"
          [class.desktop-only]="item[3] === 'desktop'"
        >
          <span class="material-icons">{{ item[1] }}</span
          >{{ item[2] }}
        </a>
        <button class="exit" (click)="auth.logout()">
          <span class="material-icons">logout</span>Sign out
        </button>
      </nav>
      <div class="main-col">
        <div
          class="push-strip"
          *ngIf="!setup && pushState === 'default' && !pushDismissed && user.profile.notifications"
        >
          <span class="material-icons">notifications_active</span>
          <span class="push-strip-text">
            Enable push notifications for announcements, fee reminders, and live alerts.
          </span>
          <button type="button" class="push-strip-btn" (click)="enablePushAlerts()">
            Enable Alerts
          </button>
          <button
            type="button"
            class="push-strip-close"
            (click)="dismissPushStrip()"
            aria-label="Dismiss notification prompt"
          >
            <span class="material-icons">close</span>
          </button>
        </div>
        <section class="content"><ng-content></ng-content></section>
        <app-lib-footer [compact]="true"></app-lib-footer>
      </div>
    </div>
  </div>`,
})
export class WorkspaceComponent implements OnDestroy {
  auth = inject(AuthService);
  notifications = inject(NotificationService);
  notices = inject(NoticeService);
  push = inject(PushNotificationService);
  admin = this.auth.canEdit();
  base = this.admin ? '/admin/' : '/student/';
  completion = profileCompletion;
  private pollTimer?: ReturnType<typeof setInterval>;
  private themeSub?: Subscription;
  private seenNoticeIds = new Set<string>();
  private firstNoticeLoad = true;
  pushState: PushPermissionState = 'default';
  pushDismissed = sessionStorage.getItem('sl:push-dismissed') === '1';

  get setup() {
    return !this.admin && !this.auth.currentUserValue?.profile.name;
  }
  count = 0;
  links = this.admin
    ? [
        ['dashboard', 'dashboard', 'Dashboard', ''],
        ['seats', 'event_seat', 'Seats', ''],
        ['students', 'groups', 'Students', ''],
        ['registration-requests', 'how_to_reg', 'Requests', ''],
        ['payments', 'account_balance_wallet', 'Payments', ''],
        ['expenses', 'receipt_long', 'Expenses', ''],
        ...(this.auth.isAdmin() ? [['complaints', 'forum', 'Complaints', '']] : []),
        ['notifications', 'campaign', 'Notices', ''],
        ['resources', 'menu_book', 'Resources', ''],
        ['settings', 'settings', 'Settings', ''],
      ]
    : [
        ['home', 'home', 'Home', ''],
        ['seats', 'event_seat', 'Seats', ''],
        ['fees', 'account_balance_wallet', 'Fees', ''],
        ['explore', 'apps', 'Explore', ''],
        ['notifications', 'notifications_none', 'Inbox', 'desktop'],
        ['profile', 'person_outline', 'Profile', ''],
      ];

  constructor() {
    this.themeSub = this.auth.currentUser$.subscribe((user) => {
      if (typeof document !== 'undefined') {
        const theme = user?.profile.theme || 'system';
        document.documentElement.setAttribute('data-theme', theme);
      }
    });

    if (!this.setup && this.auth.currentUserValue?.profile.notifications) {
      // Enable push notifications (native FCM or Web Notification API) for BOTH admin and student.
      void this.push.initializePushNotifications(false).then((s) => (this.pushState = s));

      if (this.admin) {
        this.notifications.startListening();
        void this.notifications.getUnreadCount().then((n) => (this.count = n));
      } else {
        void this.syncStudentNotices();
        this.pollTimer = setInterval(() => {
          if (document.visibilityState === 'visible') {
            void this.syncStudentNotices();
          }
        }, 60000);
      }
    }
  }

  private async syncStudentNotices() {
    try {
      await this.notices.ensureExpiryNotice();
      const items = await this.notices.getMyNotices(50);
      this.count = items.filter((n) => !n.is_read).length;

      if (this.firstNoticeLoad) {
        items.forEach((n) => this.seenNoticeIds.add(n.id));
        this.firstNoticeLoad = false;
        return;
      }

      for (const n of items) {
        if (!n.is_read && !this.seenNoticeIds.has(n.id)) {
          this.seenNoticeIds.add(n.id);
          this.push.showAlert(n.title, n.message, '/student/notifications');
        }
      }
    } catch {
      // Silent retry on next interval.
    }
  }

  async enablePushAlerts() {
    this.pushState = await this.push.initializePushNotifications(true);
    if (this.pushState === 'granted' || this.pushState === 'denied') {
      this.pushDismissed = true;
    }
  }

  dismissPushStrip() {
    this.pushDismissed = true;
    sessionStorage.setItem('sl:push-dismissed', '1');
  }

  ngOnDestroy() {
    this.themeSub?.unsubscribe();
    this.notifications.stopListening();
    if (this.pollTimer) clearInterval(this.pollTimer);
  }
}
@Component({
  standalone: true,
  imports: [WorkspaceComponent, RouterOutlet],
  template: '<sl-workspace><router-outlet></router-outlet></sl-workspace>',
})
export class AdminShellComponent {}
@Component({
  standalone: true,
  imports: [WorkspaceComponent, RouterOutlet],
  template: '<sl-workspace><router-outlet></router-outlet></sl-workspace>',
})
export class StudentShellComponent {}
