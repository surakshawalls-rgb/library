import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SqliteService, SqliteUtilityRow } from '../core/storage/sqlite.service';
import { AuthService } from '../services/auth.service';

interface DiffResult {
  years: number;
  months: number;
  days: number;
  totalDays: number;
  weeks: number;
  remDays: number;
  businessDays: number;
  weekendDays: number;
  inverted: boolean;
}

@Component({
  standalone: true,
  selector: 'sl-date-diff',
  imports: [CommonModule, FormsModule],
  template: `
    <main class="tool-page">
      <header class="top">
        <div class="title-row">
          <h1 class="page-title"><span class="material-icons">date_range</span>Date Difference</h1>
          <span class="local-pill"><span class="material-icons">storage</span>Local SQLite</span>
        </div>
        <p class="page-sub">Calculate days between two dates, working days, exam countdowns, or add/subtract days.</p>
      </header>

      <nav class="seg" role="tablist">
        <button type="button" [class.active]="mode === 'diff'" (click)="mode = 'diff'">Between Two Dates</button>
        <button type="button" [class.active]="mode === 'add'" (click)="mode = 'add'">Add / Subtract Days</button>
      </nav>

      <!-- BETWEEN TWO DATES -->
      <section class="card" *ngIf="mode === 'diff'">
        <div class="form-grid">
          <label>Start Date<input type="date" [(ngModel)]="startDate" (ngModelChange)="calcDiff()" /></label>
          <label>End Date<input type="date" [(ngModel)]="endDate" (ngModelChange)="calcDiff()" /></label>
        </div>
        <label class="chk">
          <input type="checkbox" [(ngModel)]="includeEnd" (ngModelChange)="calcDiff()" /> Include end date (+1 day)
        </label>

        <ng-container *ngIf="diff as r">
          <div class="hero-result">
            <div class="hero-main">
              <strong>{{ r.totalDays | number }}</strong>
              <span>Total Days</span>
            </div>
            <div class="hero-sub">
              {{ r.years ? r.years + 'y ' : '' }}{{ r.months ? r.months + 'm ' : '' }}{{ r.days }}d
            </div>
          </div>

          <div class="kpi-grid">
            <div class="kpi"><small>Weeks</small><strong>{{ r.weeks | number }}w {{ r.remDays }}d</strong></div>
            <div class="kpi"><small>Weekdays (Mon–Fri)</small><strong>{{ r.businessDays | number }}</strong></div>
            <div class="kpi"><small>Weekends (Sat–Sun)</small><strong>{{ r.weekendDays | number }}</strong></div>
          </div>

          <div class="btn-row">
            <button type="button" class="btn secondary sm" (click)="copyDiff()">
              <span class="material-icons">content_copy</span>Copy
            </button>
            <button type="button" class="btn primary sm" (click)="saveDiff()">
              <span class="material-icons">save</span>Save to History
            </button>
          </div>
        </ng-container>
      </section>

      <!-- ADD / SUBTRACT DAYS -->
      <section class="card" *ngIf="mode === 'add'">
        <div class="form-grid">
          <label>Starting Date<input type="date" [(ngModel)]="baseDate" (ngModelChange)="calcAdd()" /></label>
          <label>
            Operation
            <select [(ngModel)]="op" (ngModelChange)="calcAdd()">
              <option value="add">Add (+)</option>
              <option value="sub">Subtract (−)</option>
            </select>
          </label>
        </div>
        <div class="form-grid-3">
          <label>Years<input type="number" min="0" max="100" [(ngModel)]="addYears" (ngModelChange)="calcAdd()" /></label>
          <label>Months<input type="number" min="0" max="600" [(ngModel)]="addMonths" (ngModelChange)="calcAdd()" /></label>
          <label>Days<input type="number" min="0" max="36500" [(ngModel)]="addDays" (ngModelChange)="calcAdd()" /></label>
        </div>

        <div class="chip-row">
          <button type="button" class="chip" (click)="addQuickDays(30)">+30d</button>
          <button type="button" class="chip" (click)="addQuickDays(45)">+45d</button>
          <button type="button" class="chip" (click)="addQuickDays(90)">+90d</button>
          <button type="button" class="chip" (click)="addQuickDays(180)">+180d</button>
          <button type="button" class="chip" (click)="addQuickDays(365)">+1 Year</button>
        </div>

        <div class="hero-result" *ngIf="computedDate">
          <div class="hero-main">
            <strong>{{ computedDate | date : 'd MMM y' }}</strong>
            <span>{{ computedWeekday }}</span>
          </div>
        </div>
      </section>

      <section class="card" *ngIf="history.length">
        <div class="hist-head">
          <h3>Saved Calculations (Local SQLite)</h3>
          <button type="button" class="link-btn" (click)="clearHistory()">Clear all</button>
        </div>
        <div class="hist-item" *ngFor="let h of history">
          <div>
            <strong>{{ h.title }}</strong>
            <small>{{ h.content }} · {{ h.created_at | date : 'd MMM, h:mm a' }}</small>
          </div>
          <button type="button" class="icon-del" (click)="deleteItem(h.id)" aria-label="Delete">
            <span class="material-icons">delete_outline</span>
          </button>
        </div>
      </section>

      <div class="toast-bar" *ngIf="toast">{{ toast }}</div>
    </main>
  `,
  styles: [
    `
      :host { display: block; }
      .tool-page { max-width: 820px; margin: 0 auto; padding: clamp(14px, 3vw, 28px); color: var(--ink, #0f172a); box-sizing: border-box; }
      .top { margin-bottom: 14px; }
      .title-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
      .page-title { display: flex; align-items: center; gap: 10px; margin: 0; font-size: clamp(22px, 3vw, 30px); font-weight: 800; letter-spacing: -0.02em; }
      .page-title .material-icons { color: #4f46e5; font-size: 28px; }
      .local-pill { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: rgba(16,185,129,0.14); color: #047857; }
      .local-pill .material-icons { font-size: 15px; }
      :host-context([data-theme='dark']) .local-pill { color: #6ee7b7; }
      .page-sub { margin: 4px 0 0; font-size: 14px; color: var(--muted, #475569); }

      .seg { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
      .seg button { width: auto !important; margin: 0 !important; min-height: 40px; padding: 0 16px; border-radius: 10px; border: 1px solid var(--edge, #e2e8f0); background: var(--surface, #fff); color: var(--muted, #475569); font-size: 13px; font-weight: 700; cursor: pointer; }
      .seg button.active { background: #4f46e5; border-color: #4f46e5; color: #fff; }

      .card { background: var(--surface, #fff); border: 1px solid var(--edge, #e2e8f0); border-radius: 18px; padding: clamp(14px, 3vw, 24px); margin-bottom: 14px; }
      .form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 12px; }
      .form-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-bottom: 12px; }
      label { display: grid; gap: 5px; font-size: 12.5px; font-weight: 700; color: var(--muted, #475569); }
      label.chk { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--ink, #0f172a); margin-bottom: 14px; cursor: pointer; }
      input[type='date'], input[type='number'], select {
        width: 100%; box-sizing: border-box; min-height: 44px; padding: 8px 12px;
        border-radius: 10px; border: 1px solid var(--edge, #cbd5e1); background: var(--bg, #f8fafc);
        color: var(--ink, #0f172a); font: 600 14px var(--sl-font, Inter, system-ui, sans-serif);
      }
      .chip-row { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
      .chip { width: auto !important; margin: 0 !important; min-height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--edge, #cbd5e1); background: var(--bg, #f8fafc); color: var(--ink, #0f172a); font-size: 12px; font-weight: 700; cursor: pointer; }

      .hero-result {
        padding: 20px; border-radius: 16px; margin-bottom: 14px; text-align: center;
        background: linear-gradient(135deg, #0f172a 0%, #312e81 60%, #4f46e5 100%); color: #fff;
      }
      .hero-main strong { display: block; font-size: clamp(28px, 6vw, 44px); font-weight: 800; }
      .hero-main span { font-size: 12.5px; color: #e0e7ff; text-transform: uppercase; letter-spacing: 0.06em; font-weight: 700; }
      .hero-sub { margin-top: 6px; font-size: 15px; font-weight: 700; color: #fde68a; }

      .kpi-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px; }
      .kpi { padding: 12px; border-radius: 12px; background: var(--bg, #f8fafc); border: 1px solid var(--edge, #e2e8f0); display: grid; gap: 2px; text-align: center; }
      .kpi small { font-size: 11px; font-weight: 700; color: var(--muted, #64748b); text-transform: uppercase; }
      .kpi strong { font-size: 16px; color: var(--ink, #0f172a); }

      .btn-row { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
      .btn { display: inline-flex; align-items: center; gap: 6px; width: auto !important; margin: 0 !important; min-height: 38px; padding: 0 14px; border-radius: 10px; border: 1px solid transparent; font: 700 13px var(--sl-font, Inter, system-ui, sans-serif); cursor: pointer; }
      .btn .material-icons { font-size: 18px; }
      .btn.primary { background: #4f46e5; color: #fff; }
      .btn.secondary { background: var(--tint, #eef2ff); color: var(--accent, #4f46e5); }

      .hist-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
      .hist-head h3 { margin: 0; font-size: 14.5px; }
      .hist-item { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--edge, #e2e8f0); background: var(--bg, #f8fafc); margin-bottom: 6px; }
      .hist-item strong { display: block; font-size: 13.5px; }
      .hist-item small { font-size: 12px; color: var(--muted, #64748b); }
      .link-btn { width: auto !important; min-height: 28px !important; padding: 0 6px !important; margin: 0 !important; background: none !important; border: none !important; color: #4f46e5; font-size: 12px; font-weight: 700; cursor: pointer; }
      .icon-del { width: 32px !important; height: 32px; min-height: 32px !important; padding: 0 !important; margin: 0 !important; border-radius: 8px; border: none; background: rgba(225,29,72,0.1); color: #be123c; display: grid; place-items: center; cursor: pointer; }
      .icon-del .material-icons { font-size: 17px; }
      .toast-bar { position: fixed; bottom: 84px; left: 50%; transform: translateX(-50%); padding: 10px 18px; border-radius: 999px; background: #0f172a; color: #fff; font-size: 13px; font-weight: 700; z-index: 500; }

      @media (max-width: 600px) {
        .form-grid, .kpi-grid { grid-template-columns: 1fr; }
      }
    `,
  ],
})
export class DateDiffComponent implements OnInit {
  private sqlite = inject(SqliteService);
  private auth = inject(AuthService);

  private get scope(): string {
    return this.auth.currentUserValue?.id ? `account:${this.auth.currentUserValue.id}` : 'public';
  }

  mode: 'diff' | 'add' = 'diff';
  startDate = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  endDate = new Date(Date.now() + 19800000 + 30 * 86400000).toISOString().slice(0, 10);
  includeEnd = false;
  diff: DiffResult | null = null;

  baseDate = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  op: 'add' | 'sub' = 'add';
  addYears = 0;
  addMonths = 0;
  addDays = 30;
  computedDate: string | null = null;
  computedWeekday = '';

  history: SqliteUtilityRow[] = [];
  toast = '';

  async ngOnInit() {
    this.calcDiff();
    this.calcAdd();
    this.history = await this.sqlite.getUtilityHistory(this.scope, 'datediff');
  }

  calcDiff() {
    if (!this.startDate || !this.endDate) {
      this.diff = null;
      return;
    }
    let a = new Date(this.startDate + 'T00:00:00Z');
    let b = new Date(this.endDate + 'T00:00:00Z');
    const inverted = a > b;
    if (inverted) [a, b] = [b, a];

    const rawDays = Math.round((b.getTime() - a.getTime()) / 86400000);
    const totalDays = rawDays + (this.includeEnd ? 1 : 0);

    // Calendar breakdown
    const endAdj = this.includeEnd ? new Date(b.getTime() + 86400000) : b;
    let y = endAdj.getUTCFullYear() - a.getUTCFullYear();
    let m = endAdj.getUTCMonth() - a.getUTCMonth();
    let d = endAdj.getUTCDate() - a.getUTCDate();
    if (d < 0) {
      m -= 1;
      d += new Date(Date.UTC(endAdj.getUTCFullYear(), endAdj.getUTCMonth(), 0)).getUTCDate();
    }
    if (m < 0) {
      y -= 1;
      m += 12;
    }

    // Business & weekend count (cap loop for ultra-long spans > 100 yrs)
    let businessDays = 0;
    let weekendDays = 0;
    if (totalDays <= 40000) {
      const startMs = a.getTime();
      for (let i = 0; i < totalDays; i++) {
        const dow = new Date(startMs + i * 86400000).getUTCDay();
        if (dow === 0 || dow === 6) weekendDays++;
        else businessDays++;
      }
    } else {
      weekendDays = Math.round((totalDays * 2) / 7);
      businessDays = totalDays - weekendDays;
    }

    this.diff = {
      years: y,
      months: m,
      days: d,
      totalDays,
      weeks: Math.floor(totalDays / 7),
      remDays: totalDays % 7,
      businessDays,
      weekendDays,
      inverted,
    };
  }

  addQuickDays(days: number) {
    this.op = 'add';
    this.addYears = 0;
    this.addMonths = 0;
    this.addDays = days;
    this.calcAdd();
  }

  calcAdd() {
    if (!this.baseDate) {
      this.computedDate = null;
      return;
    }
    const sign = this.op === 'sub' ? -1 : 1;
    const d = new Date(this.baseDate + 'T00:00:00Z');
    d.setUTCFullYear(d.getUTCFullYear() + sign * Math.max(0, Number(this.addYears) || 0));
    d.setUTCMonth(d.getUTCMonth() + sign * Math.max(0, Number(this.addMonths) || 0));
    d.setUTCDate(d.getUTCDate() + sign * Math.max(0, Number(this.addDays) || 0));
    this.computedDate = d.toISOString().slice(0, 10);
    this.computedWeekday = d.toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'UTC' });
  }

  async copyDiff() {
    if (!this.diff) return;
    try {
      await navigator.clipboard.writeText(
        `${this.startDate} to ${this.endDate}: ${this.diff.totalDays} days (${this.diff.years}y ${this.diff.months}m ${this.diff.days}d)`
      );
      this.flash('Copied to clipboard');
    } catch {
      this.flash('Copy failed');
    }
  }

  async saveDiff() {
    if (!this.diff) return;
    await this.sqlite.addUtilityHistory({
      scope: this.scope,
      tool: 'datediff',
      title: `${this.diff.totalDays} days (${this.diff.years}y ${this.diff.months}m ${this.diff.days}d)`,
      content: `${this.startDate} → ${this.endDate}`,
      meta: this.includeEnd ? 'inclusive' : 'exclusive',
    });
    this.history = await this.sqlite.getUtilityHistory(this.scope, 'datediff');
    this.flash('Saved locally in SQLite');
  }

  async deleteItem(id: string) {
    await this.sqlite.deleteUtilityHistory(this.scope, id);
    this.history = await this.sqlite.getUtilityHistory(this.scope, 'datediff');
  }

  async clearHistory() {
    await this.sqlite.clearUtilityHistory(this.scope, 'datediff');
    this.history = [];
    this.flash('History cleared');
  }

  private flash(msg: string) {
    this.toast = msg;
    setTimeout(() => (this.toast = ''), 2200);
  }
}
