import { CommonModule } from '@angular/common';
import { Component, Input, inject, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService, landing, profileCompletion } from '../services/auth.service';
import { LibraryService, LibraryStudent } from '../services/library.service';
import {
  NoticeCategory,
  NoticeService,
  NoticeTemplate,
  SentNotice,
  StudentNotice,
} from '../services/notice.service';
import { NotificationService } from '../services/notification.service';
import { PushNotificationService, PushPermissionState } from '../services/push-notification.service';
import { QuotesService } from '../services/quotes.service';
import { SupabaseService } from '../services/supabase.service';
import { DiaryStore } from '../student/diary-store';
import { indiaDay, occurs } from '../student/calendar';
import { HomeCalendarComponent } from './home-calendar.component';
import { ProfileTodosComponent } from './profile-todos.component';

interface Member {
  id: string;
  active: boolean;
  seat: number | null;
  shift: string | null;
  expiry: string | null;
  due: number | null;
  attendance: { date: string; status: string }[];
  fees: {
    id: string;
    payment_date: string;
    amount_paid: number;
    payment_mode: string;
    valid_until: string;
  }[];
}

function daysUntilExpiry(expiry: string | null): number | null {
  if (!expiry) return null;
  const exp = new Date(expiry.slice(0, 10) + 'T00:00:00Z').getTime();
  const today = new Date(indiaDay() + 'T00:00:00Z').getTime();
  if (Number.isNaN(exp)) return null;
  return Math.round((exp - today) / 86400000);
}

@Component({
  standalone: true,
  selector: 'sl-membership',
  imports: [CommonModule, RouterLink],
  styleUrls: ['./pages.css'],
  template: `<section class="tile member-card" [ngClass]="statusTone">
    <!-- Loading / Unavailable / Unlinked states -->
    <div class="member-head" *ngIf="!member">
      <div class="member-title-row">
        <span class="member-icon"><span class="material-icons">badge</span></span>
        <div>
          <h2>Library Membership</h2>
          <small *ngIf="loading">Checking your membership status…</small>
          <small *ngIf="unavailable">Temporarily unavailable</small>
          <small *ngIf="!loading && !unavailable">No active seat linked yet</small>
        </div>
      </div>
    </div>
    <p *ngIf="unavailable" class="member-muted">
      Membership details are temporarily unavailable. Please try again shortly or contact the library desk.
    </p>
    <div *ngIf="!loading && !unavailable && !member" class="member-empty">
      <p>Register for a library membership to view your seat, pay fees online, and download receipts.</p>
      <a class="renew-btn" routerLink="/library">Register for Membership →</a>
    </div>

    <!-- Active / Expiring / Expired Membership Card -->
    <ng-container *ngIf="member as m">
      <div class="member-head">
        <div class="member-title-row">
          <span class="member-icon" [ngClass]="statusTone">
            <span class="material-icons">{{ statusIcon }}</span>
          </span>
          <div>
            <h2>{{ statusTitle }}</h2>
            <small>Seat {{ m.seat ?? 'Unassigned' }}{{ m.shift ? ' · ' + m.shift : '' }}</small>
          </div>
        </div>
        <span class="status-pill" [ngClass]="statusTone">{{ statusBadge }}</span>
      </div>

      <!-- Expiry / Pending Renewal Alert Banner -->
      <div class="expiry-alert" *ngIf="showRenewalBanner" [ngClass]="statusTone">
        <span class="material-icons">{{ daysLeft !== null && daysLeft < 0 ? 'error_outline' : 'notifications_active' }}</span>
        <div class="expiry-copy">
          <strong>{{ renewalHeading }}</strong>
          <p>{{ renewalMessage }}</p>
        </div>
        <a class="renew-btn" routerLink="/student/fees">Renew Now →</a>
      </div>

      <!-- KPI Cards -->
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label"><span class="material-icons">event_seat</span>Seat &amp; Shift</div>
          <strong>{{ m.seat ? 'Seat #' + m.seat : 'Unassigned' }}</strong>
          <small>{{ m.shift || 'Flexible' }}</small>
        </div>
        <div class="kpi-card" [class.warn]="statusTone === 'expiring'" [class.danger]="statusTone === 'expired'">
          <div class="kpi-label"><span class="material-icons">event</span>Valid Until</div>
          <strong>{{ (m.expiry | date : 'd MMM y') || '—' }}</strong>
          <small>{{ expiryHelper }}</small>
        </div>
        <div class="kpi-card" [class.danger]="(m.due ?? 0) > 0">
          <div class="kpi-label"><span class="material-icons">account_balance_wallet</span>Outstanding</div>
          <strong>{{ m.due === null ? '—' : (m.due | currency : 'INR') }}</strong>
          <small>{{ (m.due ?? 0) > 0 ? 'Payment pending' : 'No pending dues' }}</small>
        </div>
      </div>

      <!-- History Accordions -->
      <div class="hist-list">
        <details class="hist-card">
          <summary>
            <span class="hist-sum-left">
              <span class="material-icons">fact_check</span>
              Attendance History
            </span>
            <span class="hist-count">{{ m.attendance.length }} {{ m.attendance.length === 1 ? 'record' : 'records' }}</span>
          </summary>
          <div class="hist-body">
            <p class="member-muted" *ngIf="!m.attendance.length">No attendance records yet.</p>
            <div class="hist-row" *ngFor="let a of m.attendance">
              <div class="hist-main">
                <i class="att-dot"></i>
                <strong>{{ a.date | date : 'd MMM y' }}</strong>
              </div>
              <span class="mode-pill ok">{{ a.status | titlecase }}</span>
            </div>
          </div>
        </details>

        <details class="hist-card">
          <summary>
            <span class="hist-sum-left">
              <span class="material-icons">receipt_long</span>
              Fee History &amp; Receipts
            </span>
            <span class="hist-count">{{ m.fees.length }} {{ m.fees.length === 1 ? 'payment' : 'payments' }}</span>
          </summary>
          <div class="hist-body">
            <p class="member-muted" *ngIf="!m.fees.length">No payment history recorded yet.</p>
            <div class="hist-row fee" *ngFor="let f of m.fees">
              <div class="hist-main">
                <div>
                  <strong>{{ f.payment_date | date : 'd MMM y' }}</strong>
                  <small class="rec-meta">
                    <code class="rec-chip">LIB-{{ f.id.slice(0, 8) | uppercase }}</code>
                    · Valid until {{ f.valid_until | date : 'd MMM y' }}
                  </small>
                </div>
              </div>
              <div class="fee-right">
                <strong class="fee-amt">{{ f.amount_paid | currency : 'INR' }}</strong>
                <span class="mode-pill">{{ f.payment_mode | titlecase }}</span>
              </div>
            </div>
          </div>
        </details>
      </div>

      <!-- Footer -->
      <div class="member-foot">
        <span class="id-chip">ID · {{ m.id.slice(0, 8) | uppercase }}</span>
        <div class="member-links">
          <a routerLink="/student/attendance">Monthly report →</a>
          <a routerLink="/student/fees">Pay fees &amp; receipts →</a>
          <a routerLink="/student/seats">View seat availability →</a>
        </div>
      </div>
    </ng-container>
  </section>`,
})
export class MembershipComponent {
  private auth = inject(AuthService);
  private supabase = inject(SupabaseService);
  @Input() set preloadedMember(value: Member | null | undefined) {
    if (value !== undefined) {
      this.member = value ?? undefined;
      this.loading = false;
      this.unavailable = false;
      this.receivedInput = true;
    }
  }
  private receivedInput = false;
  member?: Member;
  loading = true;
  unavailable = false;

  get daysLeft(): number | null {
    return daysUntilExpiry(this.member?.expiry ?? null);
  }

  get statusTone(): 'active' | 'expiring' | 'expired' | 'neutral' {
    if (!this.member) return 'neutral';
    const d = this.daysLeft;
    if (!this.member.active || (d !== null && d < 0)) return 'expired';
    if (d !== null && d <= 5) return 'expiring';
    return 'active';
  }

  get statusIcon(): string {
    switch (this.statusTone) {
      case 'active':
        return 'verified';
      case 'expiring':
        return 'schedule';
      case 'expired':
        return 'error_outline';
      default:
        return 'badge';
    }
  }

  get statusTitle(): string {
    switch (this.statusTone) {
      case 'active':
        return 'Active membership';
      case 'expiring':
        return 'Membership expiring soon';
      case 'expired':
        return 'Inactive membership';
      default:
        return 'Library membership';
    }
  }

  get statusBadge(): string {
    const d = this.daysLeft;
    if (this.statusTone === 'expired') {
      return d !== null && d < 0 ? `Expired` : 'Inactive';
    }
    if (this.statusTone === 'expiring') {
      return d === 0 ? 'Expires today' : `${d}d left`;
    }
    return 'Active';
  }

  get expiryHelper(): string {
    const d = this.daysLeft;
    if (d === null) return 'No expiry set';
    if (d < 0) return `Expired ${Math.abs(d)} day${Math.abs(d) === 1 ? '' : 's'} ago`;
    if (d === 0) return 'Expires today';
    if (d === 1) return '1 day remaining';
    return `${d} days remaining`;
  }

  get showRenewalBanner(): boolean {
    if (!this.member) return false;
    const d = this.daysLeft;
    return !this.member.active || (d !== null && d <= 5) || (this.member.due ?? 0) > 0;
  }

  get renewalHeading(): string {
    const d = this.daysLeft;
    if (d !== null && d < 0) return 'Your membership has expired';
    if (d === 0) return 'Your membership expires today';
    if (d !== null && d <= 5) return `Renewal due in ${d} day${d === 1 ? '' : 's'}`;
    return 'Fee payment pending';
  }

  get renewalMessage(): string {
    const d = this.daysLeft;
    if (d !== null && d < 0)
      return 'Renew now to reactivate your seat and keep uninterrupted access to Suraksha Library.';
    if (d !== null && d <= 5)
      return 'Renew early online or at the desk to keep your seat reserved without interruption.';
    return 'Please clear your pending balance under Fees.';
  }

  constructor() {
    const id = this.auth.currentUserValue?.id;
    setTimeout(() => {
      if (this.receivedInput || !id) return;
      void this.supabase.supabase
        .rpc('library_self_summary')
        .then(({ data, error }) => {
          if (id !== this.auth.currentUserValue?.id || this.receivedInput) return;
          this.loading = false;
          this.unavailable = !!error || data?.owner !== id;
          if (!this.unavailable) this.member = data.member;
        });
    });
  }
}

@Component({
  standalone: true,
  selector: 'sl-tools',
  imports: [CommonModule, RouterLink],
  styleUrls: ['./pages.css'],
  template: `<div class="tiles">
    <a
      *ngFor="let link of links"
      [routerLink]="'/student/' + link[0]"
      [queryParams]="link[3] ? { tool: link[3] } : null"
      ><span class="material-icons">{{ link[1] }}</span
      >{{ link[2] }}</a
    >
  </div>`,
})
export class ToolsComponent {
  links: [string, string, string, string?][] = [
    ['attendance', 'bar_chart', 'Report'],
    ['seats', 'event_seat', 'Seats'],
    ['fees', 'account_balance_wallet', 'Fees'],
    ['diary', 'auto_stories', 'Diary'],
    ['utilities/calculator', 'calculate', 'Calculator'],
    ['clock', 'timer', 'Clock'],
    ['games', 'extension', 'Games'],
    ['utilities', 'swap_horiz', 'Converter', 'converter'],
    ['utilities', 'document_scanner', 'Scanner', 'scanner'],
    ['utilities', 'picture_as_pdf', 'PDF Tools', 'pdf'],
    ['pdf-editor', 'edit_document', 'PDF Editor'],
    ['image-editor', 'tune', 'Img Editor'],
    ['utilities', 'qr_code_2', 'QR Codes', 'qr'],
    ['utilities', 'text_snippet', 'OCR', 'ocr'],
    ['age', 'cake', 'Age Calc'],
    ['date-diff', 'date_range', 'Date Diff'],
    ['dictionary', 'translate', 'Dictionary'],
    ['resume', 'description', 'Resume'],
    ['resources', 'menu_book', 'Resources'],
    ['complaints', 'report_problem', 'Complaint'],
    ['notifications', 'notifications_none', 'Inbox'],
  ];
}

@Component({
  standalone: true,
  imports: [ToolsComponent],
  styleUrls: ['./pages.css'],
  template: `<main>
    <div class="sl-toolbar">
      <h1 class="sl-page-title"><span class="material-icons">apps</span>Explore</h1>
    </div>
    <sl-tools></sl-tools>
  </main>`,
})
export class ExploreComponent {}

@Component({
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MembershipComponent,
    ToolsComponent,
    HomeCalendarComponent,
    ProfileTodosComponent,
  ],
  styleUrls: ['./pages.css'],
  template: `<main>
    <div class="greet-row">
      <div>
        <small>{{ day | date : 'EEEE, d MMMM y' }}</small>
        <h1>Good {{ greeting }}, {{ user.full_name.split(' ')[0] }}!</h1>
      </div>
      <a
        routerLink="/student/profile"
        class="home-avatar-link"
        [attr.aria-label]="'Profile ' + pc.percent + '% complete'"
      >
        <span
          class="home-ring"
          [ngClass]="'tier-' + pc.tier"
          [style.--pct]="pc.percent"
        >
          <img *ngIf="user.profile.photo; else homeInit" [src]="user.profile.photo" alt="" />
          <ng-template #homeInit>
            <strong>{{ user.full_name.slice(0, 1) | uppercase }}</strong>
          </ng-template>
          <span class="king-badge" *ngIf="pc.tier === 'king'" title="100% Complete">👑</span>
        </span>
        <span class="pc-chip" [ngClass]="'tier-' + pc.tier">
          {{ pc.tier === 'king' ? '👑 100%' : pc.percent + '%' }}
        </span>
      </a>
    </div>
    <!-- Top Expiry / Renewal Flag (immediately visible on landing) -->
    <div class="top-flag" *ngIf="topFlag as f" [ngClass]="f.tone">
      <div class="top-flag-left">
        <span class="top-flag-icon"><span class="material-icons">{{ f.icon }}</span></span>
        <div>
          <div class="top-flag-title">
            <strong>{{ f.title }}</strong>
            <span class="status-pill" [ngClass]="f.tone">{{ f.badge }}</span>
          </div>
          <p>{{ f.message }}</p>
        </div>
      </div>
      <a class="renew-btn" routerLink="/student/fees">{{ f.cta }} →</a>
    </div>
    <section class="daily">
      <div class="daily-head">
        <small>Daily motivation</small>
        <button
          type="button"
          class="quote-btn"
          (click)="nextQuote()"
          [disabled]="quoteLoading"
          title="Load another quote"
          aria-label="Load another motivational quote"
        >
          <span class="material-icons">refresh</span>
        </button>
      </div>
      <h2>“{{ quoteText }}”</h2>
      <p class="quote-author" *ngIf="quoteAuthor">— {{ quoteAuthor }}</p>
      <span class="quote-goal" *ngIf="user.profile.goal">Your goal · {{ user.profile.goal }}</span>
    </section>
    <h2>Quick access</h2>
    <sl-tools></sl-tools>
    <sl-home-calendar></sl-home-calendar>
    <sl-profile-todos></sl-profile-todos>
    <sl-membership [preloadedMember]="memberLoaded ? member : undefined"></sl-membership>
    <section class="tile">
      <div class="inbox-head">
        <h2>Announcements &amp; Reminders</h2>
        <a routerLink="/student/notifications">View all →</a>
      </div>
      <p *ngIf="noticesLoading">Checking announcements…</p>
      <p *ngIf="!noticesLoading && !latestNotices.length">No announcements or reminders right now.</p>
      <article class="notice-mini" *ngFor="let n of latestNotices" [class.unread]="!n.is_read">
        <div class="notice-meta">
          <span class="cat-pill" [ngClass]="n.category">{{ notices.categoryLabel(n.category) }}</span>
          <small>{{ n.created_at | date : 'd MMM, h:mm a' }}</small>
        </div>
        <strong>{{ n.title }}</strong>
        <p>{{ n.message }}</p>
        <button *ngIf="!n.is_read" type="button" (click)="markNoticeRead(n.id)">Mark read</button>
      </article>
    </section>
  </main>`,
})
export class StudentHomeComponent implements OnDestroy {
  private auth = inject(AuthService);
  private supabase = inject(SupabaseService);
  private quotes = inject(QuotesService);
  notices = inject(NoticeService);
  user = this.auth.currentUserValue!;
  day = indiaDay();
  hour = new Date(Date.now() + 19800000).getUTCHours();
  greeting = this.hour < 12 ? 'morning' : this.hour < 18 ? 'afternoon' : 'evening';
  quoteText = 'Dream, dream, dream. Dreams transform into thoughts and thoughts result in action.';
  quoteAuthor = 'Dr. A.P.J. Abdul Kalam';
  quoteLoading = false;
  member: Member | null = null;
  memberLoaded = false;
  get pc() {
    return profileCompletion(this.user.profile);
  }
  upcoming: string[] = [];
  latestNotices: StudentNotice[] = [];
  noticesLoading = true;
  store = new DiaryStore();

  get topFlag(): {
    tone: 'expired' | 'expiring';
    icon: string;
    title: string;
    badge: string;
    message: string;
    cta: string;
  } | null {
    const m = this.member;
    if (!m) return null;
    const firstName = (this.user.profile.name || this.user.full_name || 'Student').trim().split(' ')[0];
    const d = daysUntilExpiry(m.expiry);
    const seatPart = m.seat ? ` (Seat #${m.seat})` : '';
    const expText = m.expiry
      ? new Date(m.expiry.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : '';
    if (!m.active || (d !== null && d < 0)) {
      return {
        tone: 'expired',
        icon: 'error_outline',
        title: 'Membership Expired',
        badge: d !== null && d < 0 ? `${Math.abs(d)}d overdue` : 'Inactive',
        message: expText
          ? `Hi ${firstName}, your library membership${seatPart} expired on ${expText}. Please renew your plan to continue using your seat.`
          : `Hi ${firstName}, your library membership${seatPart} is currently inactive. Please renew your plan to restore access.`,
        cta: 'Renew Now',
      };
    }
    if (d !== null && d <= 5) {
      return {
        tone: 'expiring',
        icon: 'schedule',
        title: d === 0 ? 'Membership Expires Today' : 'Membership Expiring Soon',
        badge: d === 0 ? 'Today' : `${d}d left`,
        message:
          d === 0
            ? `Hi ${firstName}, your library membership${seatPart} expires today (${expText}). Please renew now to continue without interruption.`
            : `Hi ${firstName}, your library membership${seatPart} expires on ${expText}. Please renew early to continue without interruption.`,
        cta: 'Renew Now',
      };
    }
    if ((m.due ?? 0) > 0) {
      return {
        tone: 'expiring',
        icon: 'account_balance_wallet',
        title: 'Fee Payment Pending',
        badge: `₹${m.due}`,
        message: `Hi ${firstName}, you have a pending fee balance of ₹${m.due}${seatPart}. Please complete payment at your convenience.`,
        cta: 'Pay Now',
      };
    }
    return null;
  }

  async ngOnInit() {
    const id = this.user.id;
    void this.nextQuote();
    void this.supabase.supabase
      .rpc('library_self_summary')
      .then(({ data, error }) => {
        if (this.auth.currentUserValue?.id !== id) return;
        if (!error && data?.owner === id) {
          this.member = data.member ?? null;
          this.memberLoaded = true;
        }
      });
    void this.notices
      .ensureExpiryNotice()
      .then(() => this.notices.getMyNotices(3))
      .then((list) => {
        if (this.auth.currentUserValue?.id === id) this.latestNotices = list;
      })
      .finally(() => {
        if (this.auth.currentUserValue?.id === id) this.noticesLoading = false;
      });
    try {
      const rows = await this.store.read('account:' + id);
      for (let i = 0; i < 7; i++) {
        const day = indiaDay(new Date(Date.now() + i * 86400000));
        for (const {
          note: { content: c },
        } of rows) {
          if (c.folder === 'notes' && c.schedule?.state === 'scheduled' && occurs(c.schedule, day))
            this.upcoming.push(day + ' ' + c.schedule.time + ' · ' + c.title);
        }
      }
    } catch {
      this.upcoming = ['Calendar storage unavailable'];
    }
  }

  async nextQuote() {
    this.quoteLoading = true;
    try {
      const q = await this.quotes.getRandomQuote();
      this.quoteText = q.quote;
      this.quoteAuthor = q.author;
    } finally {
      this.quoteLoading = false;
    }
  }

  async markNoticeRead(noticeId: string) {
    if (await this.notices.markRead(noticeId)) {
      this.latestNotices = this.latestNotices.map((n) =>
        n.id === noticeId ? { ...n, is_read: true } : n
      );
    }
  }

  ngOnDestroy() {
    void this.store.close().catch(() => {});
  }
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, MembershipComponent],
  styleUrls: ['./pages.css'],
  template: `<main>
    <h1>{{ setup ? 'Complete your profile' : 'My profile' }}</h1>
    <form class="tile" (ngSubmit)="save()">
      <div class="avatar-row">
        <img *ngIf="p.photo; else initials" class="avatar-preview" [src]="p.photo" alt="Profile photo" />
        <ng-template #initials
          ><span class="avatar-preview">{{ (p.name || user.full_name).slice(0, 1) | uppercase }}</span></ng-template
        >
        <div>
          <strong>{{ p.name || user.full_name }}</strong>
          <small>{{ user.email }}</small>
        </div>
      </div>
      <div class="fields">
        <label>Full name<input required maxlength="90" name="name" [(ngModel)]="p.name" /></label>
        <label>Mobile<input type="tel" maxlength="20" name="phone" [(ngModel)]="p.mobile" /></label>
        <label>
          Gmail
          <input
            type="email"
            maxlength="120"
            name="gmail"
            placeholder="yourname@gmail.com"
            [(ngModel)]="p.gmail"
          />
          <small class="field-hint">We will use this when migrating to Google login.</small>
        </label>
        <label
          >Preferred language<select name="language" [(ngModel)]="p.language">
            <option>English</option>
            <option>Hindi</option>
          </select></label
        >
        <label
          >Theme<select name="theme" [(ngModel)]="p.theme">
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select></label
        >
        <label *ngIf="!admin"
          >Exam or career goal<input name="goal" maxlength="120" [(ngModel)]="p.goal"
        /></label>
        <label
          >Profile photo<input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            (change)="photo($event)"
        /></label>
      </div>
      <button *ngIf="p.photo" type="button" (click)="p.photo = ''">Remove photo</button>

      <!-- Push notification settings (both admin and student) -->
      <div class="push-box">
        <div>
          <strong>Push Notifications</strong>
          <small>
            {{
              pushState === 'granted'
                ? 'Enabled on this device for announcements, fee reminders, and alerts.'
                : pushState === 'denied'
                  ? 'Blocked in browser/app settings. Enable notifications in device settings to receive alerts.'
                  : pushState === 'unsupported'
                    ? 'This browser does not support system push alerts. In-app inbox remains active.'
                    : 'Get instant alerts for announcements, expiry reminders, and fee updates.'
            }}
          </small>
        </div>
        <span class="status-pill" [ngClass]="pushState === 'granted' ? 'active' : pushState === 'denied' ? 'expired' : 'expiring'">
          {{
            pushState === 'granted'
              ? 'Enabled'
              : pushState === 'denied'
                ? 'Blocked'
                : pushState === 'unsupported'
                  ? 'In-app only'
                  : 'Off'
          }}
        </span>
        <button
          *ngIf="pushState === 'default'"
          type="button"
          class="primary"
          (click)="enablePush()"
        >
          Enable Push Alerts
        </button>
      </div>

      <label
        ><input type="checkbox" name="notifications" [(ngModel)]="p.notifications" /> Show unread
        notification count</label
      >
      <p role="status">{{ message }}</p>
      <button [disabled]="saving || !p.name.trim()" class="primary">
        {{ saving ? 'Saving…' : 'Save profile' }}
      </button>
      <button type="button" (click)="auth.logout()">Sign out</button>
    </form>
    <sl-membership *ngIf="!setup && !admin"></sl-membership>
  </main>`,
})
export class StudentProfileComponent {
  auth = inject(AuthService);
  router = inject(Router);
  push = inject(PushNotificationService);
  user = this.auth.currentUserValue!;
  admin = this.auth.canEdit();
  setup = !this.admin && !this.user.profile.name;
  p = { ...this.user.profile };
  pushState: PushPermissionState = 'default';
  message = '';
  saving = false;

  constructor() {
    void this.push.checkPermissionState().then((s) => (this.pushState = s));
  }

  async enablePush() {
    this.pushState = await this.push.initializePushNotifications(true);
    if (this.pushState === 'granted') {
      this.p.notifications = true;
      this.message = 'Push notifications enabled.';
    } else if (this.pushState === 'denied') {
      this.message = 'Notifications were blocked. Please allow them in your browser or phone settings.';
    }
  }

  async photo(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      if (file.size > 5000000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
        throw Error();
      const img = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const size = Math.min(img.width, img.height);
      canvas
        .getContext('2d')!
        .drawImage(img, (img.width - size) / 2, (img.height - size) / 2, size, size, 0, 0, 64, 64);
      img.close();
      let photo = canvas.toDataURL('image/jpeg', 0.65);
      if (photo.length > 8000) photo = canvas.toDataURL('image/jpeg', 0.4);
      if (photo.length > 8000) throw Error();
      this.p.photo = photo;
      this.message = 'Save to apply the new photo.';
    } catch {
      this.message = 'Choose a PNG, JPEG or WebP photo under 5 MB.';
    }
  }
  async save() {
    if (this.saving) return;
    this.saving = true;
    try {
      await this.auth.updateProfile(this.p);
      this.message = 'Profile saved.';
      if (this.setup)
        await this.router.navigateByUrl(landing(this.auth.currentUserValue), { replaceUrl: true });
    } catch {
      this.message = 'Could not save. Check your connection and try again.';
    } finally {
      this.saving = false;
    }
  }
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule],
  styleUrls: ['./pages.css'],
  template: `<main>
    <div class="sl-toolbar">
      <h1 class="sl-page-title">
        <span class="material-icons">{{ admin ? 'campaign' : 'notifications' }}</span>
        {{ admin ? 'Notices & Reminders' : 'My Notifications' }}
      </h1>
      <button type="button" class="sl-icon-btn primary" (click)="reload()" title="Refresh" aria-label="Refresh">
        <span class="material-icons">refresh</span>
      </button>
    </div>

    <!-- Admin: Send Announcements & Personal Reminders with Predefined Templates (retires Bulk WhatsApp) -->
    <section class="tile" *ngIf="admin">
      <h2>1. Choose a Template</h2>
      <div class="tpl-grid">
        <button
          *ngFor="let t of notices.templates"
          type="button"
          class="tpl-card"
          [class.selected]="selectedTemplateKey === t.key"
          (click)="applyTemplate(t)"
        >
          <span class="material-icons">{{ t.icon }}</span>
          <strong>{{ t.label }}</strong>
        </button>
      </div>
      <p class="tpl-hint" *ngIf="activeTemplateHint">{{ activeTemplateHint }}</p>

      <h2 class="section-gap">2. Send Announcement or Student Reminder</h2>
      <form class="notice-form" (ngSubmit)="send()">
        <div class="fields">
          <label>
            Audience
            <select name="audience" [(ngModel)]="audience">
              <option value="all">All students (announcement)</option>
              <option value="student">Specific student(s) (personal)</option>
            </select>
          </label>
          <label>
            Category
            <select name="category" [(ngModel)]="category">
              <option value="announcement">Announcement</option>
              <option value="fee_reminder">Fee Reminder</option>
              <option value="renewal">Renewal Reminder</option>
              <option value="holiday">Holiday Notice</option>
              <option value="personal">Personal Message</option>
            </select>
          </label>
        </div>

        <div *ngIf="audience === 'student'" class="student-picker">
          <label>
            Select students ({{ selectedIds.size }} selected)
            <input
              type="search"
              name="studentSearch"
              placeholder="Search student by name or mobile…"
              [(ngModel)]="studentSearch"
            />
          </label>
          <div class="student-list">
            <label class="student-opt" *ngFor="let s of filteredStudents">
              <input
                type="checkbox"
                [checked]="selectedIds.has(s.id)"
                (change)="toggleStudent(s.id)"
              />
              <span>{{ s.name }}</span>
              <small>{{ s.mobile }}</small>
            </label>
          </div>
        </div>

        <label>
          Title
          <input required maxlength="140" name="title" placeholder="e.g. Library closed on 25 Dec" [(ngModel)]="title" />
        </label>
        <label>
          Message
          <textarea
            required
            rows="3"
            maxlength="2000"
            name="message"
            placeholder="Write your announcement or reminder…"
            [(ngModel)]="message"
          ></textarea>
        </label>

        <!-- Live student inbox preview -->
        <div class="notice-preview" *ngIf="title.trim() || message.trim()">
          <small>Student Inbox Preview</small>
          <div class="notice-meta">
            <span class="cat-pill" [ngClass]="category">{{ notices.categoryLabel(category) }}</span>
            <small>Just now</small>
          </div>
          <strong>{{ title || 'Notice title' }}</strong>
          <p>{{ message || 'Your message preview appears here.' }}</p>
        </div>

        <p role="status" *ngIf="sendStatus">{{ sendStatus }}</p>
        <button
          type="submit"
          class="primary"
          [disabled]="sending || !title.trim() || !message.trim() || (audience === 'student' && !selectedIds.size)"
        >
          {{ sending ? 'Sending…' : audience === 'all' ? 'Send to All Students' : 'Send to Selected (' + selectedIds.size + ')' }}
        </button>
      </form>
    </section>

    <!-- Admin: Sent Notices history -->
    <section class="tile" *ngIf="admin">
      <h2>Sent Announcements &amp; Reminders ({{ sentNotices.length }})</h2>
      <p *ngIf="!sentNotices.length">No announcements or reminders sent yet.</p>
      <article class="notice-mini" *ngFor="let n of sentNotices">
        <div class="notice-meta">
          <span class="cat-pill" [ngClass]="n.category">{{ notices.categoryLabel(n.category) }}</span>
          <small>
            {{ n.audience === 'all' ? 'All students' : 'To: ' + (n.target_student_name || 'Student') }} ·
            {{ n.created_at | date : 'd MMM y, h:mm a' }}
          </small>
        </div>
        <strong>{{ n.title }}</strong>
        <p>{{ n.message }}</p>
      </article>
    </section>

    <!-- Student: ONLY library announcements + own personal notices (never other students' data) -->
    <section class="tile" *ngIf="!admin">
      <p *ngIf="loading">Loading notifications…</p>
      <p *ngIf="!loading && !myNotices.length">No announcements or personal reminders yet.</p>
      <article class="notice-mini" *ngFor="let n of myNotices" [class.unread]="!n.is_read">
        <div class="notice-meta">
          <span class="cat-pill" [ngClass]="n.category">{{ notices.categoryLabel(n.category) }}</span>
          <small>{{ n.created_at | date : 'd MMM y, h:mm a' }}</small>
        </div>
        <strong>{{ n.title }}</strong>
        <p>{{ n.message }}</p>
        <button *ngIf="!n.is_read" type="button" (click)="readNotice(n.id)">Mark as read</button>
      </article>
    </section>

    <!-- Admin only: Existing operational activity feed -->
    <section class="tile" *ngIf="admin">
      <details>
        <summary>Admin Activity Feed · {{ items.length }} recent alerts</summary>
        <p *ngIf="!items.length">No operational alerts to show.</p>
        <article class="notice-mini" *ngFor="let item of items">
          <strong>{{ item.title }}</strong>
          <p>{{ item.content }}</p>
          <button *ngIf="!item.is_read" type="button" (click)="read(item.id)">Mark as read</button>
        </article>
      </details>
    </section>
  </main>`,
})
export class InboxComponent {
  auth = inject(AuthService);
  service = inject(NotificationService);
  notices = inject(NoticeService);
  library = inject(LibraryService);

  admin = this.auth.canEdit();
  loading = true;
  myNotices: StudentNotice[] = [];
  sentNotices: SentNotice[] = [];
  items: Awaited<ReturnType<NotificationService['getAllNotifications']>> = [];

  // Admin composer state
  students: LibraryStudent[] = [];
  studentSearch = '';
  selectedIds = new Set<string>();
  selectedTemplateKey = 'custom';
  activeTemplateHint = '';
  audience: 'all' | 'student' = 'all';
  category: NoticeCategory = 'announcement';
  title = '';
  message = '';
  sending = false;
  sendStatus = '';

  async ngOnInit() {
    await this.reload();
    if (this.admin) {
      this.students = await this.library.getAllStudents().catch(() => []);
    }
  }

  applyTemplate(t: NoticeTemplate) {
    this.selectedTemplateKey = t.key;
    this.category = t.category;
    this.title = t.title;
    this.message = t.message;
    this.activeTemplateHint = t.hint;
    this.sendStatus = '';
  }

  async reload() {
    this.loading = true;
    try {
      if (this.admin) {
        const [sent, feed] = await Promise.all([
          this.notices.listSentNotices(50),
          this.service.getAllNotifications(30, 0),
        ]);
        this.sentNotices = sent;
        this.items = feed;
      } else {
        await this.notices.ensureExpiryNotice();
        this.myNotices = await this.notices.getMyNotices(50);
      }
    } finally {
      this.loading = false;
    }
  }

  get filteredStudents(): LibraryStudent[] {
    const q = this.studentSearch.trim().toLowerCase();
    if (!q) return this.students.slice(0, 40);
    return this.students
      .filter((s) => `${s.name} ${s.mobile}`.toLowerCase().includes(q))
      .slice(0, 40);
  }

  toggleStudent(id: string) {
    if (this.selectedIds.has(id)) this.selectedIds.delete(id);
    else this.selectedIds.add(id);
  }

  async send() {
    if (this.sending || !this.title.trim() || !this.message.trim()) return;
    this.sending = true;
    this.sendStatus = '';
    try {
      const res = await this.notices.sendNotice({
        title: this.title,
        message: this.message,
        category: this.category,
        targetStudentIds: this.audience === 'student' ? Array.from(this.selectedIds) : null,
      });
      if (!res.success) {
        this.sendStatus = res.message || 'Could not send notice.';
        return;
      }
      this.sendStatus =
        this.audience === 'all'
          ? 'Announcement sent to all students.'
          : `Reminder sent to ${res.sent || this.selectedIds.size} student(s).`;
      this.title = '';
      this.message = '';
      this.selectedTemplateKey = 'custom';
      this.activeTemplateHint = '';
      this.selectedIds.clear();
      await this.reload();
    } finally {
      this.sending = false;
    }
  }

  async readNotice(id: string) {
    if (await this.notices.markRead(id)) {
      this.myNotices = this.myNotices.map((n) => (n.id === id ? { ...n, is_read: true } : n));
    }
  }

  async read(id: string) {
    if (await this.service.markAsRead(id)) await this.reload();
  }
}
