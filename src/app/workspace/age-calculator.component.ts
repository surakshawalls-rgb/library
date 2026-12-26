import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SqliteService, SqliteUtilityRow } from '../core/storage/sqlite.service';
import { AuthService } from '../services/auth.service';

interface AgeResult {
  years: number;
  months: number;
  days: number;
  totalDays: number;
  totalWeeks: number;
  remDays: number;
  totalMonths: number;
  totalHours: number;
  nextBirthdayDays: number;
  nextBirthdayWeekday: string;
  bornWeekday: string;
}

@Component({
  standalone: true,
  selector: 'sl-age-calculator',
  imports: [CommonModule, FormsModule],
  template: `
    <main class="tool-page">
      <header class="top">
        <div class="title-row">
          <h1 class="page-title"><span class="material-icons">cake</span>Age Calculator</h1>
          <span class="local-pill"><span class="material-icons">storage</span>Local SQLite</span>
        </div>
        <p class="page-sub">Exact age in years, months &amp; days — perfect for SSC, UPSC, NEET, Banking &amp; Railway cut-off checks.</p>
      </header>

      <section class="card">
        <div class="form-grid">
          <label>
            Date of Birth
            <input type="date" [(ngModel)]="dob" (ngModelChange)="calculate()" />
          </label>
          <label>
            Age as on Date
            <input type="date" [(ngModel)]="asOf" (ngModelChange)="calculate()" />
          </label>
        </div>

        <div class="chip-row">
          <button type="button" class="chip" (click)="setAsOfToday()">Today</button>
          <button type="button" class="chip" (click)="setAsOf('2026-01-01')">1 Jan 2026</button>
          <button type="button" class="chip" (click)="setAsOf('2026-08-01')">1 Aug 2026</button>
          <button type="button" class="chip" (click)="setAsOf('2027-01-01')">1 Jan 2027</button>
        </div>

        <p class="err" *ngIf="error">{{ error }}</p>

        <ng-container *ngIf="result as r">
          <div class="hero-result">
            <div class="hero-num">
              <strong>{{ r.years }}</strong><span>Years</span>
            </div>
            <div class="hero-num">
              <strong>{{ r.months }}</strong><span>Months</span>
            </div>
            <div class="hero-num">
              <strong>{{ r.days }}</strong><span>Days</span>
            </div>
          </div>

          <div class="kpi-grid">
            <div class="kpi"><small>Total Months</small><strong>{{ r.totalMonths | number }}</strong></div>
            <div class="kpi"><small>Total Weeks</small><strong>{{ r.totalWeeks | number }}w {{ r.remDays }}d</strong></div>
            <div class="kpi"><small>Total Days</small><strong>{{ r.totalDays | number }}</strong></div>
            <div class="kpi"><small>Total Hours</small><strong>{{ r.totalHours | number }}</strong></div>
            <div class="kpi"><small>Born On</small><strong>{{ r.bornWeekday }}</strong></div>
            <div class="kpi accent"><small>Next Birthday</small><strong>{{ r.nextBirthdayDays === 0 ? 'Today!' : r.nextBirthdayDays + ' days' }}</strong><small>{{ r.nextBirthdayWeekday }}</small></div>
          </div>

          <!-- Exam Eligibility Check -->
          <div class="elig-box">
            <strong>Quick Exam Age Check</strong>
            <div class="elig-inputs">
              <label>Min Age<input type="number" min="1" max="100" [(ngModel)]="minAge" /></label>
              <label>Max Age<input type="number" min="1" max="120" [(ngModel)]="maxAge" /></label>
              <span class="elig-badge" [class.ok]="isEligible" [class.no]="!isEligible">
                {{ isEligible ? 'Eligible' : 'Not Eligible' }}
              </span>
            </div>
          </div>

          <div class="btn-row">
            <button type="button" class="btn secondary sm" (click)="copyResult()">
              <span class="material-icons">content_copy</span>Copy
            </button>
            <button type="button" class="btn primary sm" (click)="saveResult()">
              <span class="material-icons">save</span>Save to History
            </button>
          </div>
        </ng-container>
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

      .card { background: var(--surface, #fff); border: 1px solid var(--edge, #e2e8f0); border-radius: 18px; padding: clamp(14px, 3vw, 24px); margin-bottom: 14px; }
      .form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 12px; }
      label { display: grid; gap: 5px; font-size: 12.5px; font-weight: 700; color: var(--muted, #475569); }
      input[type='date'], input[type='number'] {
        width: 100%; box-sizing: border-box; min-height: 44px; padding: 8px 12px;
        border-radius: 10px; border: 1px solid var(--edge, #cbd5e1); background: var(--bg, #f8fafc);
        color: var(--ink, #0f172a); font: 600 14px var(--sl-font, Inter, system-ui, sans-serif);
      }
      .chip-row { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 16px; }
      .chip { width: auto !important; margin: 0 !important; min-height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--edge, #cbd5e1); background: var(--bg, #f8fafc); color: var(--ink, #0f172a); font-size: 12px; font-weight: 700; cursor: pointer; }
      .chip:hover { border-color: #4f46e5; color: #4f46e5; }
      .err { color: #be123c; font-weight: 700; font-size: 13px; margin: 0 0 10px; }

      .hero-result {
        display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px;
        padding: 18px; border-radius: 16px; margin-bottom: 14px;
        background: linear-gradient(135deg, #0f172a 0%, #312e81 60%, #4f46e5 100%); color: #fff; text-align: center;
      }
      .hero-num strong { display: block; font-size: clamp(28px, 6vw, 44px); font-weight: 800; line-height: 1.05; }
      .hero-num span { font-size: 12px; font-weight: 600; color: #e0e7ff; text-transform: uppercase; letter-spacing: 0.06em; }

      .kpi-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px; }
      .kpi { padding: 12px; border-radius: 12px; background: var(--bg, #f8fafc); border: 1px solid var(--edge, #e2e8f0); display: grid; gap: 2px; }
      .kpi.accent { background: var(--tint, #eef2ff); border-color: rgba(79,70,229,0.28); }
      .kpi small { font-size: 11px; font-weight: 700; color: var(--muted, #64748b); text-transform: uppercase; }
      .kpi strong { font-size: 16px; color: var(--ink, #0f172a); }

      .elig-box { padding: 12px 14px; border-radius: 12px; background: var(--bg, #f8fafc); border: 1px solid var(--edge, #e2e8f0); margin-bottom: 14px; display: grid; gap: 8px; }
      .elig-inputs { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; }
      .elig-inputs label { width: 100px; }
      .elig-badge { padding: 8px 14px; border-radius: 999px; font-size: 13px; font-weight: 800; }
      .elig-badge.ok { background: rgba(16,185,129,0.16); color: #047857; }
      .elig-badge.no { background: rgba(225,29,72,0.14); color: #be123c; }
      :host-context([data-theme='dark']) .elig-badge.ok { color: #6ee7b7; }
      :host-context([data-theme='dark']) .elig-badge.no { color: #fda4af; }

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
        .form-grid { grid-template-columns: 1fr; }
        .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
    `,
  ],
})
export class AgeCalculatorComponent implements OnInit {
  private sqlite = inject(SqliteService);
  private auth = inject(AuthService);

  private get scope(): string {
    return this.auth.currentUserValue?.id ? `account:${this.auth.currentUserValue.id}` : 'public';
  }

  dob = '2002-05-15';
  asOf = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  minAge = 18;
  maxAge = 27;
  result: AgeResult | null = null;
  error = '';
  history: SqliteUtilityRow[] = [];
  toast = '';

  async ngOnInit() {
    this.calculate();
    this.history = await this.sqlite.getUtilityHistory(this.scope, 'age');
  }

  setAsOfToday() {
    this.asOf = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
    this.calculate();
  }

  setAsOf(d: string) {
    this.asOf = d;
    this.calculate();
  }

  get isEligible(): boolean {
    if (!this.result) return false;
    return this.result.years >= this.minAge && (this.result.years < this.maxAge || (this.result.years === this.maxAge && this.result.months === 0 && this.result.days === 0));
  }

  calculate() {
    this.error = '';
    if (!this.dob || !this.asOf) {
      this.result = null;
      return;
    }
    const birth = new Date(this.dob + 'T00:00:00Z');
    const target = new Date(this.asOf + 'T00:00:00Z');
    if (birth > target) {
      this.error = 'Date of birth cannot be after the selected date.';
      this.result = null;
      return;
    }

    let y = target.getUTCFullYear() - birth.getUTCFullYear();
    let m = target.getUTCMonth() - birth.getUTCMonth();
    let d = target.getUTCDate() - birth.getUTCDate();
    if (d < 0) {
      m -= 1;
      const prevMonthDays = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), 0)).getUTCDate();
      d += prevMonthDays;
    }
    if (m < 0) {
      y -= 1;
      m += 12;
    }

    const totalDays = Math.round((target.getTime() - birth.getTime()) / 86400000);
    let nextBday = new Date(Date.UTC(target.getUTCFullYear(), birth.getUTCMonth(), birth.getUTCDate()));
    if (nextBday < target) nextBday = new Date(Date.UTC(target.getUTCFullYear() + 1, birth.getUTCMonth(), birth.getUTCDate()));
    const nextBirthdayDays = Math.round((nextBday.getTime() - target.getTime()) / 86400000);

    const fmtDay = (dt: Date) => dt.toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'UTC' });

    this.result = {
      years: y,
      months: m,
      days: d,
      totalDays,
      totalWeeks: Math.floor(totalDays / 7),
      remDays: totalDays % 7,
      totalMonths: y * 12 + m,
      totalHours: totalDays * 24,
      nextBirthdayDays,
      nextBirthdayWeekday: fmtDay(nextBday),
      bornWeekday: fmtDay(birth),
    };
  }

  async copyResult() {
    if (!this.result) return;
    const text = `Age on ${this.asOf}: ${this.result.years} years, ${this.result.months} months, ${this.result.days} days (DOB: ${this.dob})`;
    try {
      await navigator.clipboard.writeText(text);
      this.flash('Copied to clipboard');
    } catch {
      this.flash('Copy failed');
    }
  }

  async saveResult() {
    if (!this.result) return;
    await this.sqlite.addUtilityHistory({
      scope: this.scope,
      tool: 'age',
      title: `${this.result.years}y ${this.result.months}m ${this.result.days}d`,
      content: `DOB ${this.dob} → as on ${this.asOf}`,
      meta: this.isEligible ? 'eligible' : 'check',
    });
    this.history = await this.sqlite.getUtilityHistory(this.scope, 'age');
    this.flash('Saved locally in SQLite');
  }

  async deleteItem(id: string) {
    await this.sqlite.deleteUtilityHistory(this.scope, id);
    this.history = await this.sqlite.getUtilityHistory(this.scope, 'age');
  }

  async clearHistory() {
    await this.sqlite.clearUtilityHistory(this.scope, 'age');
    this.history = [];
    this.flash('History cleared');
  }

  private flash(msg: string) {
    this.toast = msg;
    setTimeout(() => (this.toast = ''), 2200);
  }
}
