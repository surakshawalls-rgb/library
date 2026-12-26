import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { SupabaseService } from '../services/supabase.service';
import { indiaDay, monthDays } from '../student/calendar';
import { getHoliday } from '../student/holidays';
import {
  AttendanceEntry,
  durationMinutes,
  formatDuration,
  formatTime12,
} from './attendance-utils';

interface DayReport {
  date: string;
  dayNum: number;
  weekday: string;
  kind: 'completed' | 'checked_in' | 'holiday' | 'absent' | 'upcoming';
  holidayName?: string;
  checkIn?: string | null;
  checkOut?: string | null;
  minutes: number | null;
  barPct: number;
}

@Component({
  standalone: true,
  selector: 'sl-student-attendance',
  imports: [CommonModule, RouterLink],
  styleUrls: ['./pages.css'],
  template: `
    <main>
      <div class="sl-toolbar">
        <h1 class="sl-page-title">
          <span class="material-icons">bar_chart</span>Monthly Attendance Report
        </h1>
        <div class="sl-toolbar-actions">
          <a routerLink="/student/home" class="sl-icon-btn" title="Back to Home" aria-label="Back to Home">
            <span class="material-icons">arrow_back</span>
          </a>
        </div>
      </div>

      <!-- Month Picker Bar -->
      <section class="tile rep-controls">
        <div>
          <strong>{{ viewDay | date : 'MMMM yyyy' }}</strong>
          <small>
            {{
              loading
                ? 'Loading your attendance report…'
                : linked
                  ? 'Tap any bar to inspect check-in, check-out, and study duration.'
                  : 'Link your library membership to view your attendance report.'
            }}
          </small>
        </div>
        <div class="cal-nav">
          <button type="button" (click)="move(-1)" aria-label="Previous month">‹</button>
          <button type="button" class="today-btn" (click)="goToday()">This Month</button>
          <button type="button" (click)="move(1)" aria-label="Next month">›</button>
        </div>
      </section>

      <!-- KPI Cards -->
      <section class="rep-kpis" *ngIf="!loading && linked">
        <div class="kpi-card rep-ok">
          <div class="kpi-label"><span class="material-icons">check_circle</span>Attended</div>
          <strong>{{ attendedCount }} <span class="kpi-sub">/ {{ elapsedWorkingDays }} days</span></strong>
          <div class="att-prog"><i [style.width.%]="attendancePct"></i></div>
          <small>{{ attendancePct }}% attendance rate</small>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span class="material-icons">cancel</span>Missed Days</div>
          <strong>{{ absentCount }}</strong>
          <small>{{ holidayCount }} holiday{{ holidayCount === 1 ? '' : 's' }} excluded</small>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span class="material-icons">schedule</span>Total Hours</div>
          <strong>{{ formatDuration(totalMinutes) }}</strong>
          <small>{{ completedCount }} session{{ completedCount === 1 ? '' : 's' }} with check-out</small>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span class="material-icons">trending_up</span>Avg / Day</div>
          <strong>{{ formatDuration(avgMinutes) }}</strong>
          <small>Across logged check-out days</small>
        </div>
      </section>

      <!-- Monthly Bar Graph -->
      <section class="tile chart-card" *ngIf="!loading && linked">
        <div class="chart-head">
          <h2>Daily Attendance &amp; Study Hours</h2>
          <div class="chart-legend">
            <span><i class="lg completed"></i>In &amp; Out</span>
            <span><i class="lg checked_in"></i>Checked In</span>
            <span><i class="lg holiday"></i>Holiday</span>
            <span><i class="lg absent"></i>Missed</span>
          </div>
        </div>

        <div class="chart-wrap">
          <div class="y-axis">
            <span>12h</span>
            <span>8h</span>
            <span>4h</span>
            <span>0h</span>
          </div>
          <div class="bars-scroll">
            <div class="bars-grid">
              <button
                *ngFor="let d of dayRows"
                type="button"
                class="bar-col"
                [class.selected]="selected?.date === d.date"
                [attr.aria-label]="d.date + ' ' + d.kind"
                (click)="selected = d"
              >
                <div class="bar-track">
                  <div
                    class="bar-fill"
                    [ngClass]="d.kind"
                    [style.height.%]="d.barPct"
                    [title]="barTooltip(d)"
                  ></div>
                </div>
                <span class="bar-day">{{ d.dayNum }}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Selected day inspector -->
        <div class="day-inspector" *ngIf="selected as s">
          <div class="insp-left">
            <div class="insp-title">
              <strong>{{ s.date | date : 'EEEE, d MMM y' }}</strong>
              <span class="status-pill" [ngClass]="pillClass(s.kind)">{{ kindLabel(s) }}</span>
            </div>
            <div class="insp-meta">
              <span>Check-In: <b>{{ formatTime12(s.checkIn) }}</b></span>
              <span>Check-Out: <b>{{ formatTime12(s.checkOut) }}</b></span>
              <span>Duration: <b>{{ formatDuration(s.minutes) }}</b></span>
            </div>
          </div>
          <button
            *ngIf="s.date === today && s.kind === 'checked_in'"
            type="button"
            class="primary"
            [disabled]="checkingOut"
            (click)="checkOutToday()"
          >
            {{ checkingOut ? 'Saving…' : 'Check Out Now' }}
          </button>
        </div>
        <p class="att-msg" [class.err]="checkoutErr" role="status" *ngIf="checkoutMsg">{{ checkoutMsg }}</p>
      </section>

      <!-- Day-by-Day Table -->
      <section class="tile" *ngIf="!loading && linked">
        <div class="inbox-head">
          <h2>Attendance Log ({{ filteredRows.length }})</h2>
          <div class="seg-btns">
            <button type="button" [class.active]="filter === 'all'" (click)="filter = 'all'">All Days</button>
            <button type="button" [class.active]="filter === 'attended'" (click)="filter = 'attended'">Attended Only</button>
          </div>
        </div>

        <p class="member-muted" *ngIf="!filteredRows.length">No attendance records match this filter.</p>

        <div class="log-table" *ngIf="filteredRows.length">
          <div class="log-row log-head">
            <span>Date</span>
            <span>Status</span>
            <span>Check-In</span>
            <span>Check-Out</span>
            <span>Hours</span>
          </div>
          <div class="log-row" *ngFor="let r of filteredRows" [class.today-row]="r.date === today">
            <span><strong>{{ r.date | date : 'd MMM' }}</strong> <small class="wk">{{ r.weekday }}</small></span>
            <span><span class="status-pill" [ngClass]="pillClass(r.kind)">{{ kindLabel(r) }}</span></span>
            <span>{{ formatTime12(r.checkIn) }}</span>
            <span>{{ formatTime12(r.checkOut) }}</span>
            <span><strong>{{ formatDuration(r.minutes) }}</strong></span>
          </div>
        </div>
      </section>

      <!-- Unlinked empty state -->
      <section class="tile" *ngIf="!loading && !linked">
        <p>No active library membership is linked to your account yet.</p>
        <a class="renew-btn" routerLink="/library">Register for Membership →</a>
      </section>
    </main>
  `,
  styles: [
    `
      .sl-toolbar-actions {
        display: flex;
        gap: 6px;
      }
      .rep-controls {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px;
        padding: 14px 18px;
      }
      .rep-controls strong {
        font-size: 18px;
      }
      .rep-controls small {
        margin: 2px 0 0;
        display: block;
      }
      .cal-nav {
        display: flex;
        gap: 6px;
        align-items: center;
      }
      .cal-nav button {
        margin: 0;
        min-height: 36px;
        padding: 6px 12px;
      }
      .rep-kpis {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 12px;
        margin-bottom: 20px;
      }
      .kpi-sub {
        font-size: 13px;
        font-weight: 600;
        color: var(--muted);
      }
      .att-prog {
        height: 6px;
        border-radius: 999px;
        background: var(--edge);
        overflow: hidden;
        margin: 2px 0;
      }
      .att-prog i {
        display: block;
        height: 100%;
        background: #10b981;
        border-radius: 999px;
      }
      .chart-card h2 {
        margin: 0;
      }
      .chart-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 14px;
      }
      .chart-legend {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        font-size: 12px;
        color: var(--muted);
      }
      .chart-legend span {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .lg {
        width: 10px;
        height: 10px;
        border-radius: 3px;
        display: inline-block;
      }
      .lg.completed {
        background: #10b981;
      }
      .lg.checked_in {
        background: #4f46e5;
      }
      .lg.holiday {
        background: #f59e0b;
      }
      .lg.absent {
        background: #cbd5e1;
      }
      .chart-wrap {
        display: flex;
        gap: 8px;
        align-items: stretch;
      }
      .y-axis {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        font-size: 11px;
        font-weight: 600;
        color: var(--muted);
        padding: 4px 0 22px;
        text-align: right;
        min-width: 26px;
      }
      .bars-scroll {
        flex: 1;
        min-width: 0;
        overflow-x: auto;
        padding-bottom: 4px;
      }
      .bars-grid {
        display: grid;
        grid-auto-flow: column;
        grid-auto-columns: minmax(18px, 1fr);
        gap: 4px;
        height: 190px;
        min-width: 560px;
        align-items: stretch;
      }
      .bar-col {
        margin: 0;
        padding: 0 1px;
        border: 0;
        background: transparent;
        min-height: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: flex-end;
        gap: 5px;
        border-radius: 6px;
      }
      .bar-col:hover .bar-track,
      .bar-col.selected .bar-track {
        background: var(--tint);
      }
      .bar-col.selected .bar-day {
        color: var(--accent);
        font-weight: 800;
      }
      .bar-track {
        flex: 1;
        width: 100%;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        border-radius: 6px;
        background: rgba(148, 163, 184, 0.08);
        overflow: hidden;
      }
      .bar-fill {
        width: 100%;
        max-width: 22px;
        border-radius: 5px 5px 2px 2px;
        transition: height 200ms ease;
      }
      .bar-fill.completed {
        background: linear-gradient(180deg, #10b981 0%, #059669 100%);
      }
      .bar-fill.checked_in {
        background: linear-gradient(180deg, #6366f1 0%, #4338ca 100%);
      }
      .bar-fill.holiday {
        background: #f59e0b;
      }
      .bar-fill.absent {
        background: #e2e8f0;
      }
      .bar-fill.upcoming {
        background: transparent;
      }
      .bar-day {
        font-size: 10.5px;
        font-weight: 600;
        color: var(--muted);
        line-height: 1;
      }
      .day-inspector {
        margin-top: 14px;
        padding: 12px 14px;
        border-radius: 12px;
        background: var(--bg);
        border: 1px solid var(--edge);
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px;
      }
      .insp-title {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
      }
      .insp-title strong {
        font-size: 14.5px;
      }
      .insp-meta {
        display: flex;
        flex-wrap: wrap;
        gap: 8px 18px;
        margin-top: 4px;
        font-size: 13px;
        color: var(--muted);
      }
      .insp-meta b {
        color: var(--ink);
      }
      .att-msg {
        margin: 8px 0 0;
        font-size: 12.5px;
        font-weight: 600;
        color: #047857;
      }
      .att-msg.err {
        color: #dc2626;
      }
      .seg-btns {
        display: flex;
        gap: 4px;
      }
      .seg-btns button {
        margin: 0;
        min-height: 34px;
        padding: 5px 11px;
        font-size: 12px;
        background: var(--bg);
        color: var(--muted);
        border: 1px solid var(--edge);
      }
      .seg-btns button.active {
        background: #4f46e5;
        color: #ffffff;
        border-color: #4f46e5;
      }
      .log-table {
        display: grid;
      }
      .log-row {
        display: grid;
        grid-template-columns: 1.2fr 1.2fr 1fr 1fr 0.8fr;
        align-items: center;
        gap: 8px;
        padding: 10px 8px;
        border-top: 1px solid var(--edge);
        font-size: 13.5px;
      }
      .log-row.log-head {
        border-top: none;
        font-size: 11.5px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--muted);
      }
      .log-row.today-row {
        background: var(--tint);
        border-radius: 10px;
      }
      .wk {
        margin: 0;
        font-size: 11.5px;
      }
      @media (max-width: 820px) {
        .rep-kpis {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
      @media (max-width: 560px) {
        .log-row.log-head {
          display: none;
        }
        .log-row {
          grid-template-columns: 1fr auto;
          gap: 4px 10px;
        }
      }
    `,
  ],
})
export class StudentAttendanceComponent implements OnInit {
  private auth = inject(AuthService);
  private supabase = inject(SupabaseService);

  today = indiaDay();
  viewDay = indiaDay();
  loading = true;
  linked = false;
  attendanceMap = new Map<string, AttendanceEntry>();
  dayRows: DayReport[] = [];
  selected?: DayReport;
  filter: 'all' | 'attended' = 'all';
  checkingOut = false;
  checkoutMsg = '';
  checkoutErr = false;

  formatTime12 = formatTime12;
  formatDuration = formatDuration;

  async ngOnInit() {
    const uid = this.auth.currentUserValue?.id;
    if (!uid) return;
    try {
      const { data, error } = await this.supabase.supabase.rpc('library_self_summary');
      if (uid !== this.auth.currentUserValue?.id) return;
      if (!error && data?.member) {
        this.linked = true;
        const rows = (data.member.attendance ?? []) as AttendanceEntry[];
        this.attendanceMap = new Map(rows.map((r) => [String(r.date).slice(0, 10), r]));
      }
    } finally {
      this.loading = false;
      this.rebuild();
    }
  }

  move(delta: number) {
    this.viewDay = monthDays(this.viewDay, delta)[0];
    this.rebuild();
  }

  goToday() {
    this.viewDay = this.today;
    this.rebuild();
  }

  private rebuild() {
    const days = monthDays(this.viewDay);
    const MAX_MINS = 12 * 60; // 12-hour scale
    this.dayRows = days.map((date) => {
      const dayNum = Number(date.slice(-2));
      const weekday = new Date(date + 'T00:00:00Z').toLocaleDateString('en-IN', {
        weekday: 'short',
        timeZone: 'UTC',
      });
      const hol = getHoliday(date);
      const att = this.attendanceMap.get(date);

      if (att) {
        const mins = durationMinutes(att.check_in_time, att.check_out_time);
        const kind = mins !== null ? 'completed' : 'checked_in';
        const barPct =
          mins !== null
            ? Math.max(12, Math.min(100, Math.round((mins / MAX_MINS) * 100)))
            : 28; // visible marker when checked in without check-out
        return {
          date,
          dayNum,
          weekday,
          kind,
          holidayName: hol ?? undefined,
          checkIn: att.check_in_time,
          checkOut: att.check_out_time,
          minutes: mins,
          barPct,
        };
      }
      if (hol) {
        return {
          date,
          dayNum,
          weekday,
          kind: 'holiday',
          holidayName: hol,
          minutes: null,
          barPct: 18,
        };
      }
      if (date > this.today) {
        return {
          date,
          dayNum,
          weekday,
          kind: 'upcoming',
          minutes: null,
          barPct: 0,
        };
      }
      return {
        date,
        dayNum,
        weekday,
        kind: 'absent',
        minutes: null,
        barPct: 8,
      };
    });

    this.selected =
      this.dayRows.find((d) => d.date === this.today) ??
      this.dayRows.find((d) => d.kind === 'completed' || d.kind === 'checked_in') ??
      this.dayRows[0];
  }

  get attendedCount(): number {
    return this.dayRows.filter((d) => d.kind === 'completed' || d.kind === 'checked_in').length;
  }

  get completedCount(): number {
    return this.dayRows.filter((d) => d.kind === 'completed').length;
  }

  get absentCount(): number {
    return this.dayRows.filter((d) => d.kind === 'absent').length;
  }

  get holidayCount(): number {
    return this.dayRows.filter((d) => d.kind === 'holiday').length;
  }

  get elapsedWorkingDays(): number {
    return this.attendedCount + this.absentCount;
  }

  get attendancePct(): number {
    if (!this.elapsedWorkingDays) return 0;
    return Math.round((this.attendedCount / this.elapsedWorkingDays) * 100);
  }

  get totalMinutes(): number {
    return this.dayRows.reduce((sum, d) => sum + (d.minutes ?? 0), 0);
  }

  get avgMinutes(): number | null {
    if (!this.completedCount) return null;
    return Math.round(this.totalMinutes / this.completedCount);
  }

  get filteredRows(): DayReport[] {
    const list =
      this.filter === 'attended'
        ? this.dayRows.filter((d) => d.kind === 'completed' || d.kind === 'checked_in')
        : this.dayRows.filter((d) => d.kind !== 'upcoming');
    return [...list].reverse();
  }

  kindLabel(d: DayReport): string {
    switch (d.kind) {
      case 'completed':
        return 'Present';
      case 'checked_in':
        return 'Checked In';
      case 'holiday':
        return d.holidayName || 'Holiday';
      case 'absent':
        return 'Missed';
      default:
        return 'Upcoming';
    }
  }

  pillClass(kind: DayReport['kind']): string {
    if (kind === 'completed') return 'active';
    if (kind === 'checked_in' || kind === 'holiday') return 'expiring';
    return 'expired';
  }

  barTooltip(d: DayReport): string {
    return `${d.date}: ${this.kindLabel(d)}${d.minutes ? ' (' + formatDuration(d.minutes) + ')' : ''}`;
  }

  async checkOutToday() {
    if (this.checkingOut) return;
    this.checkingOut = true;
    this.checkoutMsg = '';
    this.checkoutErr = false;
    try {
      const { data, error } = await this.supabase.supabase.rpc('library_mark_my_checkout', {
        p_date: this.today,
      });
      if (error) {
        this.checkoutErr = true;
        this.checkoutMsg = 'Could not mark check-out right now. Please try again.';
        return;
      }
      if (!data?.success) {
        this.checkoutErr = true;
        this.checkoutMsg = data?.message || 'Could not mark check-out.';
        return;
      }
      const existing = this.attendanceMap.get(this.today);
      this.attendanceMap.set(this.today, {
        date: this.today,
        status: data.status || existing?.status || 'present',
        check_in_time: data.check_in_time || existing?.check_in_time,
        check_out_time: data.check_out_time,
      });
      this.checkoutMsg = data.already_checked_out
        ? 'Check-out was already marked for today.'
        : 'Checked out successfully. Great study session!';
      this.rebuild();
    } finally {
      this.checkingOut = false;
    }
  }
}
