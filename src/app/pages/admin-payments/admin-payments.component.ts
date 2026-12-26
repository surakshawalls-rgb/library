import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { BreadcrumbComponent } from '../../components/breadcrumb/breadcrumb.component';
import { PaymentService } from '../../core/payments/payment.service';
import { PaymentOrderRecord, PaymentRecord, paiseToRupees } from '../../core/payments/razorpay.models';
import { LibraryFeePayment, LibraryService, LibraryStudent } from '../../services/library.service';

@Component({
  standalone: true,
  selector: 'app-admin-payments',
  imports: [CommonModule, FormsModule, RouterLink, BreadcrumbComponent],
  styleUrls: ['../../workspace/pages.css'],
  template: `
    <main class="admin-payments">
      <div class="sl-toolbar">
        <h1 class="sl-page-title"><span class="material-icons">account_balance_wallet</span>Payments</h1>
        <div class="sl-icon-actions">
          <a routerLink="/admin/students" class="sl-icon-btn" title="Collect offline fee" aria-label="Collect offline fee">
            <span class="material-icons">person_add</span>
          </a>
          <button type="button" class="sl-icon-btn primary" (click)="load()" [disabled]="loading" title="Refresh" aria-label="Refresh">
            <span class="material-icons">refresh</span>
          </button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi"><span>Today's collection</span><strong>{{ todayCollection | currency : 'INR' }}</strong></div>
        <div class="kpi"><span>This month</span><strong>{{ monthCollection | currency : 'INR' }}</strong></div>
        <div class="kpi emerald"><span>Online (Razorpay)</span><strong>{{ onlineCollection | currency : 'INR' }}</strong></div>
        <div class="kpi"><span>Offline (Desk)</span><strong>{{ offlineCollection | currency : 'INR' }}</strong></div>
        <div class="kpi amber"><span>Outstanding dues</span><strong>{{ outstandingTotal | currency : 'INR' }}</strong></div>
        <div class="kpi"><span>Pending orders</span><strong>{{ pendingOrders.length }}</strong></div>
      </div>

      <section class="tile" *ngIf="statusMessage">
        <p role="status">{{ statusMessage }}</p>
      </section>

      <section class="tile">
        <div class="filters">
          <input type="search" placeholder="Search receipt, order or payment ID" [(ngModel)]="search" />
          <select [(ngModel)]="sourceFilter">
            <option value="all">All sources</option>
            <option value="online">Online (Razorpay)</option>
            <option value="offline">Offline (Cash / UPI / Card)</option>
          </select>
          <select [(ngModel)]="statusFilter">
            <option value="all">All statuses</option>
            <option value="captured">Captured / Paid</option>
            <option value="pending">Pending / Authorized</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </section>

      <section class="tile" *ngIf="pendingOrders.length">
        <h2>Pending Razorpay Orders ({{ pendingOrders.length }})</h2>
        <div class="row-list">
          <article *ngFor="let o of pendingOrders" class="tx-row">
            <div>
              <strong>{{ o.receipt }} · {{ paiseToRupees(o.amount_paise) | currency : 'INR' }}</strong>
              <small>{{ studentName(o.student_id) }} · {{ o.razorpay_order_id }} · {{ o.status | uppercase }}</small>
            </div>
            <button type="button" (click)="checkOrder(o.razorpay_order_id)" [disabled]="checking === o.razorpay_order_id">
              {{ checking === o.razorpay_order_id ? 'Checking…' : 'Check Status' }}
            </button>
          </article>
        </div>
      </section>

      <section class="tile">
        <h2>Transactions ({{ filteredTransactions.length }})</h2>
        <p *ngIf="loading">Loading payments…</p>
        <p *ngIf="!loading && !filteredTransactions.length">No matching transactions found.</p>
        <div class="row-list" *ngIf="!loading && filteredTransactions.length">
          <article *ngFor="let tx of filteredTransactions" class="tx-row">
            <div>
              <strong>{{ tx.receipt }} · {{ tx.amount | currency : 'INR' }}</strong>
              <small>
                {{ tx.student }} · {{ tx.date | date : 'd MMM y' }} · {{ tx.sourceLabel }} ·
                <span class="chip" [ngClass]="tx.status">{{ tx.status | uppercase }}</span>
              </small>
            </div>
            <button type="button" *ngIf="tx.status === 'captured' || tx.status === 'paid'" (click)="print(tx)">
              Receipt
            </button>
          </article>
        </div>
      </section>
    </main>
  `,
  styles: [
    `
      .admin-payments {
        max-width: 1280px;
      }
      .hero-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
      }
      .kpi-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
        gap: 12px;
        margin-bottom: 18px;
      }
      .kpi {
        background: var(--surface);
        border: 1px solid var(--edge);
        border-radius: 14px;
        padding: 16px;
        display: grid;
        gap: 6px;
      }
      .kpi span {
        font-size: 12px;
        color: var(--muted);
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      .kpi strong {
        font-size: 22px;
        color: var(--ink);
      }
      .kpi.emerald strong {
        color: #10b981;
      }
      .kpi.amber strong {
        color: #d97706;
      }
      .filters {
        display: grid;
        grid-template-columns: 2fr 1fr 1fr;
        gap: 10px;
      }
      .filters input,
      .filters select {
        min-height: 44px;
        padding: 10px 12px;
        border-radius: 10px;
        border: 1px solid var(--edge);
        background: var(--bg);
        color: var(--ink);
      }
      .row-list {
        display: grid;
      }
      .tx-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
        padding: 12px 0;
        border-top: 1px solid var(--edge);
      }
      .tx-row small {
        display: block;
        margin: 2px 0 0;
      }
      .chip {
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 700;
        background: var(--tint);
        color: var(--accent);
      }
      .chip.captured,
      .chip.paid {
        background: rgba(16, 185, 129, 0.14);
        color: #047857;
      }
      .chip.failed {
        background: rgba(239, 68, 68, 0.14);
        color: #b91c1c;
      }
      @media (max-width: 720px) {
        .filters {
          grid-template-columns: 1fr;
        }
      }
    `,
  ],
})
export class AdminPaymentsComponent implements OnInit {
  private library = inject(LibraryService);
  private payment = inject(PaymentService);
  paiseToRupees = paiseToRupees;

  loading = true;
  students: LibraryStudent[] = [];
  studentMap = new Map<string, LibraryStudent>();
  legacyFees: LibraryFeePayment[] = [];
  orders: PaymentOrderRecord[] = [];
  onlinePayments: PaymentRecord[] = [];

  search = '';
  sourceFilter: 'all' | 'online' | 'offline' = 'all';
  statusFilter: 'all' | 'captured' | 'pending' | 'failed' = 'all';
  checking = '';
  statusMessage = '';

  async ngOnInit() {
    await this.load();
  }

  async load() {
    this.loading = true;
    this.statusMessage = '';
    try {
      const [students, fees, orders, payments] = await Promise.all([
        this.library.getAllStudents(),
        this.library.getPaymentHistory(),
        this.payment.getOrders(),
        this.payment.getPayments(),
      ]);
      this.students = students;
      this.studentMap = new Map(students.map((s) => [s.id, s]));
      this.legacyFees = fees;
      this.orders = orders;
      this.onlinePayments = payments;
    } catch {
      this.statusMessage = 'Could not load some payment records. Check database migrations and permissions.';
    } finally {
      this.loading = false;
    }
  }

  studentName(id: string): string {
    return this.studentMap.get(id)?.name || 'Student ' + id.slice(0, 8);
  }

  get pendingOrders(): PaymentOrderRecord[] {
    return this.orders.filter((o) => o.status === 'created' || o.status === 'authorized');
  }

  get todayIso(): string {
    return new Date().toISOString().slice(0, 10);
  }

  get monthIso(): string {
    return new Date().toISOString().slice(0, 7);
  }

  get todayCollection(): number {
    return this.legacyFees
      .filter((f) => (f.payment_date || '').startsWith(this.todayIso))
      .reduce((sum, f) => sum + Number(f.amount_paid || 0), 0);
  }

  get monthCollection(): number {
    return this.legacyFees
      .filter((f) => (f.payment_date || '').startsWith(this.monthIso))
      .reduce((sum, f) => sum + Number(f.amount_paid || 0), 0);
  }

  get onlineCollection(): number {
    return this.onlinePayments
      .filter((p) => p.payment_status === 'captured')
      .reduce((sum, p) => sum + paiseToRupees(p.amount_paise), 0);
  }

  get offlineCollection(): number {
    return this.legacyFees
      .filter((f) => !(f.notes || '').startsWith('Online Razorpay'))
      .reduce((sum, f) => sum + Number(f.amount_paid || 0), 0);
  }

  get outstandingTotal(): number {
    return this.students
      .filter((s) => s.payment_pending)
      .reduce((sum, s) => sum + Number(s.pending_payment_amount || 0), 0);
  }

  get mergedTransactions() {
    const online = this.onlinePayments.map((p) => ({
      receipt: p.receipt_number,
      amount: paiseToRupees(p.amount_paise),
      date: p.paid_at || p.created_at,
      studentId: p.student_id,
      student: this.studentName(p.student_id),
      source: 'online' as const,
      sourceLabel: `ONLINE_RAZORPAY (${p.payment_method || 'razorpay'})`,
      status: p.payment_status === 'authorized' ? 'pending' : p.payment_status,
      razorpayPaymentId: p.razorpay_payment_id,
      seatNo: null as number | null,
    }));
    const offline = this.legacyFees
      .filter((f) => !(f.notes || '').startsWith('Online Razorpay'))
      .map((f) => ({
        receipt: 'LIB-' + f.id.slice(0, 8).toUpperCase(),
        amount: Number(f.amount_paid || 0),
        date: f.payment_date,
        studentId: f.student_id,
        student: this.studentName(f.student_id),
        source: 'offline' as const,
        sourceLabel: 'OFFLINE_' + (f.payment_mode || 'cash').toUpperCase(),
        status: 'paid',
        razorpayPaymentId: undefined as string | undefined,
        seatNo: f.seat_no ?? null,
      }));
    return [...online, ...offline].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }

  get filteredTransactions() {
    const q = this.search.trim().toLowerCase();
    return this.mergedTransactions.filter((t) => {
      if (this.sourceFilter !== 'all' && t.source !== this.sourceFilter) return false;
      if (this.statusFilter !== 'all') {
        if (this.statusFilter === 'captured' && t.status !== 'captured' && t.status !== 'paid') return false;
        if (this.statusFilter !== 'captured' && t.status !== this.statusFilter) return false;
      }
      if (!q) return true;
      return [t.receipt, t.student, t.sourceLabel, t.razorpayPaymentId || '']
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }

  async checkOrder(orderId: string) {
    this.checking = orderId;
    try {
      const res = await this.payment.checkStatus(orderId);
      this.statusMessage = res.message || `Order ${orderId} status: ${res.payment_status || 'checked'}.`;
      await this.load();
    } finally {
      this.checking = '';
    }
  }

  print(tx: AdminPaymentsComponent['mergedTransactions'][number]) {
    this.payment.printReceipt({
      receipt_number: tx.receipt,
      student_name: tx.student,
      student_id: tx.studentId,
      seat_no: tx.seatNo,
      payment_date: tx.date,
      amount_received: tx.amount,
      payment_method: tx.sourceLabel,
      payment_status: tx.status,
      razorpay_payment_id: tx.razorpayPaymentId,
    });
  }
}
