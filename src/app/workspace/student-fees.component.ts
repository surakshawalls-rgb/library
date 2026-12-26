import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PaymentService } from '../core/payments/payment.service';
import {
  PaymentOrderRecord,
  PaymentRecord,
  paiseToRupees,
  rupeesToPaise,
} from '../core/payments/razorpay.models';
import { AuthService } from '../services/auth.service';
import { SupabaseService } from '../services/supabase.service';
import { indiaDay } from '../student/calendar';

interface SelfMember {
  id: string;
  active: boolean;
  seat: number | null;
  shift: string | null;
  expiry: string | null;
  due: number;
  fees: {
    id: string;
    payment_date: string;
    amount_paid: number;
    payment_mode: string;
    valid_until: string;
  }[];
}

@Component({
  standalone: true,
  selector: 'sl-student-fees',
  imports: [CommonModule, FormsModule, RouterLink],
  styleUrls: ['./pages.css'],
  template: `
    <main>
      <div class="sl-toolbar">
        <h1 class="sl-page-title"><span class="material-icons">account_balance_wallet</span>Fees &amp; Receipts</h1>
        <span class="mode-badge">Secure Online Payment</span>
      </div>

      <section class="tile status-banner" *ngIf="payment.message$ | async as msg" [attr.data-state]="payment.state">
        <strong>{{ payment.state }}</strong>
        <p>{{ msg }}</p>
      </section>

      <section class="tile" *ngIf="loading"><p>Loading your payment details…</p></section>

      <section class="tile" *ngIf="!loading && !member">
        <h2>No active membership yet</h2>
        <p>
          Register for a library membership to view your seat, pay fees online, and download receipts.
          Once approved by the library admin, your details will appear here automatically.
        </p>
        <a routerLink="/library">Register for Membership →</a>
      </section>

      <ng-container *ngIf="!loading && member as m">
        <section class="tile">
          <div class="stats">
            <div>Seat &amp; shift<strong>{{ m.seat ?? 'Unassigned' }} {{ m.shift || '' }}</strong></div>
            <div>Valid until<strong>{{ (m.expiry | date : 'd MMM y') || '—' }}</strong></div>
            <div>Outstanding<strong>{{ m.due | currency : 'INR' }}</strong></div>
          </div>

          <div class="pay-box" *ngIf="m.due > 0">
            <label>
              Amount to pay (INR — full or partial)
              <input
                type="number"
                name="payAmount"
                [(ngModel)]="payAmount"
                min="1"
                [max]="m.due"
                step="1"
                [disabled]="payment.isBusy"
              />
            </label>
            <div class="pay-actions">
              <button
                type="button"
                class="primary"
                [disabled]="payment.isBusy || !validAmount"
                (click)="pay(m, m.due === payAmount ? 'outstanding_fee' : 'partial_fee')"
              >
                {{ payment.isBusy ? 'Processing…' : 'Pay ₹' + (payAmount || 0) + ' via Razorpay' }}
              </button>
              <button type="button" [disabled]="payment.isBusy" (click)="payAmount = m.due">
                Pay full (₹{{ m.due }})
              </button>
            </div>
            <small>Supports UPI, debit/credit cards, net banking &amp; enabled wallets. Offline cash payments remain supported at the library desk.</small>
          </div>
          <div class="renew-alert expired" *ngIf="m.due <= 0 && isExpired">
            <span class="material-icons">error_outline</span>
            <div>
              <strong>Membership Expired — Renewal Required</strong>
              <p>
                Your membership (Seat {{ m.seat ? '#' + m.seat : 'Unassigned' }}) expired on
                {{ (m.expiry | date : 'd MMM y') || '—' }}<ng-container *ngIf="daysLeft !== null && daysLeft < 0"> ({{ -daysLeft }} day{{ -daysLeft === 1 ? '' : 's' }} ago)</ng-container>.
                You have no previous unpaid dues, but renewal is required to reactivate your seat.
              </p>
              <small *ngIf="!m.seat">Please visit the Suraksha Library desk to get a seat assigned before renewing online.</small>
            </div>
          </div>

          <div class="renew-alert expiring" *ngIf="m.due <= 0 && !isExpired && isExpiringSoon">
            <span class="material-icons">schedule</span>
            <div>
              <strong>Membership Expiring Soon</strong>
              <p>
                Your membership (Seat {{ m.seat ? '#' + m.seat : 'Unassigned' }}) expires
                {{ daysLeft === 0 ? 'today' : 'in ' + daysLeft + ' day' + (daysLeft === 1 ? '' : 's') }}
                ({{ m.expiry | date : 'd MMM y' }}). Renew early to keep your seat without losing any remaining days.
              </p>
            </div>
          </div>

          <p class="all-clear" *ngIf="m.due <= 0 && !isExpired && !isExpiringSoon">
            ✓ Active membership · No outstanding dues. Your account is up to date.
          </p>

          <div class="renew-panel" *ngIf="m.due <= 0 && m.seat && shiftRate > 0">
            <div class="renew-head">
              <div>
                <h3>{{ isExpired ? 'Renew Membership Online' : 'Extend Membership Early' }}</h3>
                <p>
                  {{ shiftLabel }} · ₹{{ shiftRate }}/month ·
                  <span *ngIf="nextValidUntil">New valid until <strong>{{ nextValidUntil | date : 'd MMM y' }}</strong></span>
                </p>
              </div>
              <span class="renew-total">₹{{ renewalAmount }}</span>
            </div>

            <div class="duration-chips" role="group" aria-label="Renewal duration">
              <button
                type="button"
                *ngFor="let mo of durationOptions"
                [class.active]="renewalMonths === mo"
                [disabled]="payment.isBusy"
                (click)="renewalMonths = mo"
              >
                {{ mo }} {{ mo === 1 ? 'Month' : 'Months' }}
              </button>
            </div>

            <div class="pay-actions">
              <button
                type="button"
                class="primary renew-cta"
                [disabled]="payment.isBusy"
                (click)="renewOnline(m)"
              >
                <span class="material-icons">lock</span>
                {{
                  payment.isBusy
                    ? 'Processing…'
                    : 'Renew & Pay ₹' + renewalAmount + ' via Razorpay'
                }}
              </button>
            </div>
            <small class="renew-hint">
              Supports UPI, debit/credit cards, net banking &amp; wallets. Seat validity updates automatically after payment verification. Prefer cash? You can also renew at the library desk.
            </small>
          </div>
        </section>

        <section class="tile" *ngIf="pendingOrders.length">
          <h2>Pending online orders</h2>
          <article class="history-row" *ngFor="let o of pendingOrders">
            <div>
              <strong>{{ o.receipt }} · {{ paiseToRupees(o.amount_paise) | currency : 'INR' }}</strong>
              <small>{{ o.created_at | date : 'd MMM y, h:mm a' }} · {{ o.status | uppercase }}</small>
            </div>
            <button type="button" (click)="reconcile(o.razorpay_order_id)" [disabled]="checking === o.razorpay_order_id">
              {{ checking === o.razorpay_order_id ? 'Checking…' : 'Check Payment Status' }}
            </button>
          </article>
        </section>

        <section class="tile">
          <h2>Verified online transactions</h2>
          <p *ngIf="!onlinePayments.length">No online Razorpay transactions recorded yet.</p>
          <article class="history-row" *ngFor="let p of onlinePayments">
            <div>
              <strong>{{ p.receipt_number }} · {{ paiseToRupees(p.amount_paise) | currency : 'INR' }}</strong>
              <small>
                {{ (p.paid_at || p.created_at) | date : 'd MMM y, h:mm a' }} · {{ p.payment_method || 'razorpay' | uppercase }} · {{ p.payment_status | uppercase }}
              </small>
            </div>
            <button
              type="button"
              *ngIf="p.payment_status === 'captured'"
              (click)="printOnlineReceipt(p, m)"
            >
              Receipt
            </button>
          </article>
        </section>

        <section class="tile">
          <h2>Fee payment history ({{ m.fees.length }})</h2>
          <p *ngIf="!m.fees.length">No fee payments recorded yet.</p>
          <article class="history-row" *ngFor="let f of m.fees">
            <div>
              <strong>LIB-{{ f.id.slice(0, 8) | uppercase }} · {{ f.amount_paid | currency : 'INR' }}</strong>
              <small>{{ f.payment_date | date : 'd MMM y' }} · {{ f.payment_mode | uppercase }} · Valid until {{ f.valid_until }}</small>
            </div>
            <button type="button" (click)="printLegacyReceipt(f, m)">Receipt</button>
          </article>
        </section>
      </ng-container>
    </main>
  `,
  styles: [
    `
      .mode-badge {
        background: rgba(16, 185, 129, 0.14);
        color: #047857;
        border: 1px solid rgba(16, 185, 129, 0.32);
        border-radius: 999px;
        padding: 5px 10px;
        font-size: 11px;
        font-weight: 700;
        white-space: nowrap;
      }
      .status-banner {
        border-left: 4px solid #4f46e5;
      }
      .status-banner[data-state='SUCCESS'] {
        border-left-color: #10b981;
      }
      .status-banner[data-state='FAILED'] {
        border-left-color: #ef4444;
      }
      .status-banner[data-state='PENDING'],
      .status-banner[data-state='CANCELLED'] {
        border-left-color: #f59e0b;
      }
      .pay-box {
        margin-top: 18px;
        padding-top: 16px;
        border-top: 1px solid var(--edge);
      }
      .pay-box input {
        width: 100%;
        max-width: 260px;
        display: block;
        min-height: 44px;
        padding: 10px;
        margin-top: 6px;
        border-radius: 10px;
        color: var(--ink);
        background: var(--bg);
        border: 1px solid var(--edge);
        font-size: 16px;
      }
      .pay-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin: 10px 0 8px;
      }
      .renew-alert {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        margin-top: 16px;
        padding: 14px 16px;
        border-radius: 13px;
        border: 1px solid rgba(225, 29, 72, 0.35);
        background: rgba(225, 29, 72, 0.1);
        color: #be123c;
      }
      .renew-alert.expiring {
        border-color: rgba(245, 158, 11, 0.45);
        background: rgba(245, 158, 11, 0.12);
        color: #b45309;
      }
      .renew-alert .material-icons {
        font-size: 22px;
        flex-shrink: 0;
        margin-top: 1px;
      }
      .renew-alert strong {
        color: inherit;
        font-size: 14.5px;
      }
      .renew-alert p {
        margin: 4px 0;
        font-size: 13px;
        color: var(--ink);
        line-height: 1.45;
      }
      .renew-alert small {
        color: var(--muted);
        margin: 0;
        display: block;
      }
      @media (prefers-color-scheme: dark) {
        :host-context([data-theme='system']) .renew-alert.expired {
          color: #fda4af;
        }
        :host-context([data-theme='system']) .renew-alert.expiring {
          color: #fcd34d;
        }
      }
      :host-context([data-theme='dark']) .renew-alert.expired {
        color: #fda4af;
      }
      :host-context([data-theme='dark']) .renew-alert.expiring {
        color: #fcd34d;
      }
      .all-clear {
        color: #10b981 !important;
        font-weight: 600;
        margin-top: 12px;
      }
      .renew-panel {
        margin-top: 18px;
        padding: 18px;
        border-radius: 14px;
        border: 1px solid var(--edge);
        background: var(--bg);
        display: grid;
        gap: 14px;
      }
      .renew-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }
      .renew-head h3 {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
        color: var(--ink);
      }
      .renew-head p {
        margin: 4px 0 0;
        font-size: 13px;
        color: var(--muted);
      }
      .renew-head p strong {
        color: var(--ink);
      }
      .renew-total {
        font-size: 24px;
        font-weight: 800;
        color: #4f46e5;
        line-height: 1;
      }
      :host-context([data-theme='dark']) .renew-total {
        color: #a5b4fc;
      }
      .duration-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .duration-chips button {
        min-height: 38px;
        padding: 0 14px;
        border-radius: 999px;
        border: 1px solid var(--edge);
        background: var(--surface);
        color: var(--ink);
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        transition: border-color 140ms ease, background 140ms ease, color 140ms ease;
      }
      .duration-chips button.active {
        border-color: #4f46e5;
        background: #4f46e5;
        color: #ffffff;
      }
      .renew-cta {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-height: 44px;
        padding: 0 18px;
        font-weight: 700;
      }
      .renew-cta .material-icons {
        font-size: 18px;
      }
      .renew-hint {
        color: var(--muted);
        line-height: 1.45;
      }
      @media (prefers-color-scheme: dark) {
        :host-context([data-theme='system']) .mode-badge {
          color: #6ee7b7;
        }
        :host-context([data-theme='system']) .renew-total {
          color: #a5b4fc;
        }
      }
      :host-context([data-theme='dark']) .mode-badge {
        color: #6ee7b7;
      }
      .history-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
        padding: 12px 0;
        border-top: 1px solid var(--edge);
      }
      .history-row small {
        display: block;
        margin: 2px 0 0;
      }
    `,
  ],
})
export class StudentFeesComponent implements OnInit {
  private auth = inject(AuthService);
  private supabase = inject(SupabaseService);
  payment = inject(PaymentService);
  paiseToRupees = paiseToRupees;

  member?: SelfMember;
  orders: PaymentOrderRecord[] = [];
  onlinePayments: PaymentRecord[] = [];
  loading = true;
  payAmount = 0;
  renewalMonths = 1;
  readonly durationOptions = [1, 2, 3, 6, 12];
  checking = '';

  get normalizedShift(): 'full_time' | 'first_half' | 'second_half' {
    const raw = (this.member?.shift || '').toLowerCase();
    if (raw.includes('first') || raw.includes('morning')) return 'first_half';
    if (raw.includes('second') || raw.includes('evening')) return 'second_half';
    return 'full_time';
  }

  get shiftLabel(): string {
    if (this.normalizedShift === 'first_half') return 'Morning Shift';
    if (this.normalizedShift === 'second_half') return 'Evening Shift';
    return 'Full Day';
  }

  get shiftRate(): number {
    return this.normalizedShift === 'full_time' ? 450 : 250;
  }

  get renewalAmount(): number {
    return this.shiftRate * this.renewalMonths;
  }

  get nextValidFrom(): string {
    const today = indiaDay();
    const exp = this.member?.expiry?.slice(0, 10);
    if (exp && exp >= today) {
      const d = new Date(`${exp}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1);
      return d.toISOString().slice(0, 10);
    }
    return today;
  }

  get nextValidUntil(): string {
    const d = new Date(`${this.nextValidFrom}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + this.renewalMonths);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  }

  get daysLeft(): number | null {
    if (!this.member?.expiry) return null;
    const exp = new Date(this.member.expiry.slice(0, 10) + 'T00:00:00Z').getTime();
    const today = new Date(indiaDay() + 'T00:00:00Z').getTime();
    if (Number.isNaN(exp)) return null;
    return Math.round((exp - today) / 86400000);
  }

  get isExpired(): boolean {
    if (!this.member) return false;
    const d = this.daysLeft;
    return !this.member.active || (d !== null && d < 0);
  }

  get isExpiringSoon(): boolean {
    const d = this.daysLeft;
    return !this.isExpired && d !== null && d <= 5;
  }

  get pendingOrders(): PaymentOrderRecord[] {
    return this.orders.filter((o) => o.status === 'created' || o.status === 'authorized');
  }

  get validAmount(): boolean {
    if (!this.member) return false;
    const paise = rupeesToPaise(Number(this.payAmount));
    return paise >= 100 && paise <= rupeesToPaise(this.member.due);
  }

  async ngOnInit() {
    await this.reload();
  }

  async reload() {
    this.loading = true;
    const uid = this.auth.currentUserValue?.id;
    const { data, error } = await this.supabase.supabase.rpc('library_self_summary');
    if (uid !== this.auth.currentUserValue?.id) return;
    if (!error && data?.member) {
      this.member = data.member as SelfMember;
      this.payAmount = Number(this.member.due || 0);
      const [orders, payments] = await Promise.all([
        this.payment.getOrders(this.member.id),
        this.payment.getPayments(this.member.id),
      ]);
      this.orders = orders;
      this.onlinePayments = payments;
    }
    this.loading = false;
  }

  async pay(m: SelfMember, purpose: 'outstanding_fee' | 'partial_fee') {
    const user = this.auth.currentUserValue;
    if (!user || !this.validAmount) return;
    const result = await this.payment.payWithRazorpay({
      studentId: m.id,
      studentName: user.full_name,
      studentEmail: user.email,
      studentMobile: user.profile.mobile,
      amountPaise: rupeesToPaise(Number(this.payAmount)),
      purpose,
      description: `Suraksha Library ${purpose === 'partial_fee' ? 'Partial' : 'Outstanding'} Fee`,
      seatNo: m.seat,
    });
    if (result?.payment_status === 'captured' || result?.payment_status === 'pending') {
      await this.reload();
    }
  }

  async renewOnline(m: SelfMember) {
    const user = this.auth.currentUserValue;
    if (!user || !m.seat) return;
    const result = await this.payment.payWithRazorpay({
      studentId: m.id,
      studentName: user.full_name,
      studentEmail: user.email,
      studentMobile: user.profile.mobile,
      amountPaise: rupeesToPaise(this.renewalAmount),
      purpose: 'membership_renewal',
      description: `Seat #${m.seat} (${this.shiftLabel}) — ${this.renewalMonths} Month Renewal`,
      seatNo: m.seat,
      shiftType: this.normalizedShift,
      renewalMonths: this.renewalMonths,
      validFrom: this.nextValidFrom,
      validUntil: this.nextValidUntil,
    });
    if (result?.payment_status === 'captured' || result?.payment_status === 'pending') {
      await this.reload();
    }
  }

  async reconcile(orderId: string) {
    this.checking = orderId;
    try {
      await this.payment.checkStatus(orderId);
      await this.reload();
    } finally {
      this.checking = '';
    }
  }

  printOnlineReceipt(p: PaymentRecord, m: SelfMember) {
    this.payment.printReceipt({
      receipt_number: p.receipt_number,
      student_name: this.auth.currentUserValue?.full_name || 'Student',
      student_id: m.id,
      seat_no: m.seat,
      payment_date: p.paid_at || p.created_at,
      amount_received: paiseToRupees(p.amount_paise),
      remaining_balance: m.due,
      payment_method: `${p.payment_source} (${p.payment_method || 'razorpay'})`,
      payment_status: p.payment_status,
      razorpay_payment_id: p.razorpay_payment_id,
    });
  }

  printLegacyReceipt(f: SelfMember['fees'][number], m: SelfMember) {
    this.payment.printReceipt({
      receipt_number: 'LIB-' + f.id.slice(0, 8).toUpperCase(),
      student_name: this.auth.currentUserValue?.full_name || 'Student',
      student_id: m.id,
      seat_no: m.seat,
      payment_date: f.payment_date,
      amount_received: Number(f.amount_paid),
      payment_method: f.payment_mode,
      payment_status: 'paid',
      membership_period: `Valid until ${f.valid_until}`,
    });
  }
}
