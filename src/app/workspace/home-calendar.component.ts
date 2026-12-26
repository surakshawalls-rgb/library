import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { SupabaseService } from '../services/supabase.service';
import { indiaDay, monthDays, occurs } from '../student/calendar';
import { DiaryStore, Note, block } from '../student/diary-store';
import { PersonalCloudService } from '../student/personal-cloud.service';
import { Holiday, getHoliday, getHolidaysInMonth } from '../student/holidays';
import {
  AttendanceEntry,
  durationMinutes,
  formatDuration,
  formatTime12,
} from './attendance-utils';

export const LIBRARY_OPEN_HOUR = 7; // 7:00 AM IST
export const LIBRARY_CLOSE_HOUR = 20; // 8:00 PM IST

export interface LibraryHoursStatus {
  isOpen: boolean;
  label: string;
  timeFormatted: string;
  minutesIST: number;
}

export function getLibraryHoursStatus(nowMs: number = Date.now()): LibraryHoursStatus {
  const ist = new Date(nowMs + 19800000); // UTC + 05:30
  const hour = ist.getUTCHours();
  const minute = ist.getUTCMinutes();
  const minutesIST = hour * 60 + minute;
  const isOpen = minutesIST >= LIBRARY_OPEN_HOUR * 60 && minutesIST < LIBRARY_CLOSE_HOUR * 60;
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const timeFormatted = `${h12}:${String(minute).padStart(2, '0')} ${suffix}`;
  return {
    isOpen,
    label: isOpen ? 'Open · 7 AM – 8 PM' : 'Closed · Opens 7:00 AM',
    timeFormatted,
    minutesIST,
  };
}

interface AttendanceRow {
  date: string;
  status: string;
  check_in_time?: string;
}

@Component({
  standalone: true,
  selector: 'sl-home-calendar',
  imports: [CommonModule, FormsModule, RouterLink],
  styleUrls: ['./pages.css'],
  template: `
    <section class="tile cal-card">
      <div class="cal-top">
        <div>
          <h2>Attendance &amp; Calendar</h2>
          <div class="cal-chips">
            <span class="mini-chip ok">Present: {{ monthPresentCount }}</span>
            <span class="mini-chip amber">Holidays: {{ monthHolidays.length }}</span>
            <span class="mini-chip indigo">Events: {{ monthEventsCount }}</span>
          </div>
        </div>
        <div class="cal-nav">
          <a routerLink="/student/attendance" class="report-btn">
            <span class="material-icons">bar_chart</span>Monthly Report
          </a>
          <button type="button" (click)="move(-1)" aria-label="Previous month">‹</button>
          <strong>{{ viewDay | date : 'MMM yyyy' }}</strong>
          <button type="button" (click)="move(1)" aria-label="Next month">›</button>
          <button type="button" class="today-btn" (click)="goToday()">Today</button>
        </div>
      </div>

      <div class="cal-grid">
        <div class="cal-split">
          <!-- Month grid -->
          <div>
            <div class="cal-weekdays">
              <small *ngFor="let w of weekdays">{{ w }}</small>
            </div>
            <div class="cal-days">
              <button
                *ngFor="let d of days; first as first"
                type="button"
                class="cal-day"
                [style.grid-column-start]="first ? offset : null"
                [class.selected]="selectedDay === d"
                [class.today]="d === today"
                [class.present]="attendanceMap.has(d)"
                [class.holiday]="!!getHoliday(d)"
                [attr.aria-label]="d"
                (click)="selectedDay = d; statusMsg = ''; statusError = false"
              >
                <span>{{ +d.slice(-2) }}</span>
                <span class="dots">
                  <i class="dot present" *ngIf="attendanceMap.has(d)"></i>
                  <i class="dot holiday" *ngIf="getHoliday(d)"></i>
                  <i class="dot event" *ngIf="eventsForDay(d).length"></i>
                </span>
              </button>
            </div>
            <div class="cal-legend">
              <span><i class="dot present"></i>Present</span>
              <span><i class="dot holiday"></i>Holiday</span>
              <span><i class="dot event"></i>Event</span>
            </div>
          </div>

          <!-- Selected date panel -->
          <div class="day-panel">
            <div class="day-head">
              <strong>{{ selectedDay | date : 'EEEE, d MMM y' }}</strong>
              <span class="hol-badge" *ngIf="getHoliday(selectedDay) as h">{{ h }}</span>
            </div>

            <!-- Library hours pill -->
            <div class="hours-pill" [class.open]="hours.isOpen" [class.closed]="!hours.isOpen">
              <span class="hours-dot"></span>
              <strong>{{ hours.label }}</strong>
              <small>Now: {{ hours.timeFormatted }} IST</small>
            </div>

            <!-- Attendance box -->
            <div class="att-box">
              <ng-container *ngIf="attendanceMap.get(selectedDay) as att; else notMarked">
                <div class="att-done-row">
                  <div class="att-ok">
                    <span class="material-icons">check_circle</span>
                    <div>
                      <strong>
                        {{ att.check_out_time ? 'Session Completed' : 'Checked In (' + (att.status | titlecase) + ')' }}
                      </strong>
                      <small>
                        In: {{ formatTime12(att.check_in_time) }}
                        <ng-container *ngIf="att.check_out_time">
                          · Out: {{ formatTime12(att.check_out_time) }}
                          · <b>{{ formatDuration(durationMinutes(att.check_in_time, att.check_out_time)) }}</b>
                        </ng-container>
                      </small>
                    </div>
                  </div>
                  <button
                    *ngIf="selectedDay === today && !att.check_out_time"
                    type="button"
                    class="checkout-btn"
                    [disabled]="marking"
                    (click)="markCheckOut(selectedDay)"
                  >
                    {{ marking ? 'Saving…' : 'Check Out' }}
                  </button>
                </div>
              </ng-container>
              <ng-template #notMarked>
                <div class="att-actions" *ngIf="linked && selectedDay === today">
                  <ng-container *ngIf="hours.isOpen; else closedNow">
                    <span class="att-muted">You have not marked today's attendance yet.</span>
                    <button
                      type="button"
                      class="primary"
                      [disabled]="marking"
                      (click)="markAttendance(selectedDay)"
                    >
                      {{ marking ? 'Saving…' : 'Mark Present' }}
                    </button>
                  </ng-container>
                  <ng-template #closedNow>
                    <div class="att-closed-note">
                      <span class="material-icons">schedule</span>
                      <div>
                        <strong>Attendance window is closed</strong>
                        <p>
                          Self check-in is allowed only between <b>7:00 AM and 8:00 PM</b> (IST).
                          Current time: {{ hours.timeFormatted }}.
                        </p>
                      </div>
                    </div>
                  </ng-template>
                </div>
                <div class="att-actions" *ngIf="!linked">
                  <span class="att-muted">Link your membership to mark daily attendance.</span>
                </div>
                <div class="att-actions" *ngIf="linked && selectedDay > today">
                  <span class="att-muted">Future date — attendance opens on this day (7:00 AM – 8:00 PM).</span>
                </div>
                <div class="att-actions" *ngIf="linked && selectedDay < today">
                  <span class="att-muted">Self check-in is for today only. Contact the library desk for past dates.</span>
                </div>
              </ng-template>
              <p class="att-msg" [class.err]="statusError" role="status" *ngIf="statusMsg">
                {{ statusMsg }}
              </p>
            </div>

            <!-- Events for selected date -->
            <div class="events-box">
              <div class="ev-head">
                <small>Events ({{ eventsForDay(selectedDay).length }})</small>
                <button type="button" class="add-ev" (click)="addingEvent = !addingEvent">
                  {{ addingEvent ? 'Cancel' : '+ Add event' }}
                </button>
              </div>

              <form class="ev-form" *ngIf="addingEvent" (ngSubmit)="saveEvent()">
                <input
                  type="text"
                  name="evTitle"
                  required
                  maxlength="120"
                  placeholder="Event or study target"
                  [(ngModel)]="newTitle"
                />
                <input type="time" name="evTime" [(ngModel)]="newTime" />
                <button type="submit" class="primary" [disabled]="!newTitle.trim() || savingEvent">
                  Save
                </button>
              </form>

              <p class="ev-empty" *ngIf="!eventsForDay(selectedDay).length && !addingEvent">
                No events planned for this day.
              </p>
              <div class="ev-item" *ngFor="let ev of eventsForDay(selectedDay)">
                <strong>{{ ev.content.title }}</strong>
                <small *ngIf="ev.content.schedule?.time">{{ ev.content.schedule?.time }}</small>
              </div>
            </div>

            <!-- Month Holidays list -->
            <div class="hol-list" *ngIf="monthHolidays.length">
              <small>Holidays in {{ viewDay | date : 'MMMM' }}</small>
              <div class="hol-row" *ngFor="let h of monthHolidays">
                <span>{{ h.date | date : 'd MMM' }}</span>
                <strong>{{ h.name }}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  `,
  styles: [
    `
      .cal-card {
        padding: clamp(14px, 2.5vw, 22px);
      }
      .cal-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px;
        margin-bottom: 14px;
      }
      .cal-top h2 {
        margin: 0 0 6px;
      }
      .cal-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .mini-chip {
        font-size: 11px;
        font-weight: 700;
        padding: 3px 9px;
        border-radius: 999px;
      }
      .mini-chip.ok {
        background: rgba(16, 185, 129, 0.14);
        color: #047857;
      }
      .mini-chip.amber {
        background: rgba(245, 158, 11, 0.16);
        color: #b45309;
      }
      .mini-chip.indigo {
        background: var(--tint);
        color: var(--accent);
      }
      .cal-nav {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
      }
      .report-btn {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        min-height: 36px;
        padding: 6px 12px;
        border-radius: 10px;
        background: #4f46e5;
        color: #ffffff !important;
        font-size: 12.5px;
        font-weight: 700;
        text-decoration: none;
        white-space: nowrap;
      }
      .report-btn:hover {
        background: #4338ca;
        text-decoration: none;
      }
      .report-btn .material-icons {
        font-size: 16px;
      }
      .att-done-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px;
      }
      .checkout-btn {
        margin: 0;
        min-height: 36px;
        padding: 6px 14px;
        border-radius: 9px;
        background: #0f172a;
        color: #ffffff;
        font-size: 12.5px;
        font-weight: 700;
      }
      .checkout-btn:hover {
        background: #1e293b;
      }
      .cal-nav button {
        margin: 0;
        min-height: 36px;
        padding: 6px 10px;
      }
      .cal-nav .today-btn {
        font-size: 12px;
      }
      .cal-split {
        display: grid;
        grid-template-columns: 1.2fr 1fr;
        gap: 16px;
        align-items: start;
      }
      .cal-weekdays,
      .cal-days {
        display: grid;
        grid-template-columns: repeat(7, minmax(0, 1fr));
        gap: 5px;
        text-align: center;
      }
      .cal-weekdays small {
        font-size: 11px;
        font-weight: 700;
        margin: 0 0 4px;
      }
      .cal-day {
        margin: 0;
        width: 100%;
        min-width: 0;
        height: 48px;
        min-height: 44px;
        padding: 4px 2px;
        border-radius: 10px;
        background: var(--bg);
        color: var(--ink);
        border: 1px solid var(--edge);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 3px;
        font-size: 13px;
        font-weight: 600;
      }
      .cal-day.present {
        background: rgba(16, 185, 129, 0.12);
        border-color: rgba(16, 185, 129, 0.4);
      }
      .cal-day.holiday {
        background: rgba(245, 158, 11, 0.12);
        border-color: rgba(245, 158, 11, 0.45);
      }
      .cal-day.today {
        box-shadow: inset 0 0 0 1.5px #4f46e5;
      }
      .cal-day.selected {
        background: #4f46e5;
        color: #ffffff;
        border-color: #4f46e5;
      }
      .dots {
        display: flex;
        gap: 3px;
        height: 6px;
        align-items: center;
      }
      .dot {
        display: inline-block;
        width: 6px;
        height: 6px;
        border-radius: 50%;
      }
      .dot.present {
        background: #10b981;
      }
      .dot.holiday {
        background: #f59e0b;
      }
      .dot.event {
        background: #4f46e5;
      }
      .cal-day.selected .dot.event {
        background: #ffffff;
      }
      .cal-legend {
        display: flex;
        gap: 14px;
        margin-top: 10px;
        font-size: 12px;
        color: var(--muted);
      }
      .cal-legend span {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .day-panel {
        background: var(--bg);
        border: 1px solid var(--edge);
        border-radius: 14px;
        padding: 14px;
        display: grid;
        gap: 12px;
      }
      .day-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }
      .day-head strong {
        font-size: 14px;
      }
      .hol-badge {
        font-size: 11px;
        font-weight: 700;
        padding: 3px 8px;
        border-radius: 999px;
        background: rgba(245, 158, 11, 0.2);
        color: #b45309;
      }
      .hours-pill {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        padding: 8px 11px;
        border-radius: 10px;
        font-size: 12px;
        border: 1px solid var(--edge);
      }
      .hours-pill strong {
        font-size: 12px;
        display: inline;
        color: inherit;
      }
      .hours-pill small {
        margin: 0 0 0 auto;
        font-size: 11px;
        color: inherit;
        opacity: 0.85;
      }
      .hours-pill.open {
        background: rgba(16, 185, 129, 0.1);
        border-color: rgba(16, 185, 129, 0.35);
        color: #047857;
      }
      .hours-pill.closed {
        background: rgba(245, 158, 11, 0.1);
        border-color: rgba(245, 158, 11, 0.35);
        color: #b45309;
      }
      .hours-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: currentColor;
        flex-shrink: 0;
      }
      .att-box {
        background: var(--surface);
        border: 1px solid var(--edge);
        border-radius: 12px;
        padding: 12px;
      }
      .att-ok {
        display: flex;
        align-items: center;
        gap: 10px;
        color: #047857;
      }
      .att-ok strong {
        color: #047857;
        font-size: 14px;
      }
      .att-ok small {
        margin: 0;
        display: block;
        color: var(--muted);
        font-size: 12px;
      }
      .att-closed-note {
        display: flex;
        align-items: flex-start;
        gap: 9px;
        color: #b45309;
        width: 100%;
      }
      .att-closed-note .material-icons {
        font-size: 20px;
        margin-top: 1px;
        flex-shrink: 0;
      }
      .att-closed-note strong {
        font-size: 13px;
        color: var(--ink);
        margin-bottom: 2px;
      }
      .att-closed-note p {
        margin: 0;
        font-size: 12px;
        color: var(--muted);
        line-height: 1.4;
      }
      .att-actions {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }
      .att-muted {
        font-size: 12.5px;
        color: var(--muted);
      }
      .att-actions button {
        margin: 0;
        min-height: 38px;
        padding: 6px 14px;
        font-size: 13px;
      }
      .att-msg {
        margin: 8px 0 0;
        font-size: 12px;
        font-weight: 600;
        color: #047857;
      }
      .att-msg.err {
        color: #dc2626;
      }
      .events-box {
        background: var(--surface);
        border: 1px solid var(--edge);
        border-radius: 12px;
        padding: 12px;
        display: grid;
        gap: 8px;
      }
      .ev-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .ev-head small {
        margin: 0;
        font-weight: 700;
      }
      .add-ev {
        margin: 0;
        min-height: 32px;
        padding: 4px 10px;
        font-size: 12px;
      }
      .ev-form {
        display: grid;
        gap: 6px;
      }
      .ev-form input {
        min-height: 38px;
        padding: 6px 10px;
        border-radius: 8px;
        border: 1px solid var(--edge);
        background: var(--bg);
        color: var(--ink);
        width: 100%;
        box-sizing: border-box;
      }
      .ev-form button {
        margin: 0;
        min-height: 36px;
      }
      .ev-empty {
        margin: 0;
        font-size: 12px;
        color: var(--muted);
      }
      .ev-item {
        padding: 6px 0;
        border-top: 1px solid var(--edge);
      }
      .ev-item strong {
        font-size: 13px;
      }
      .ev-item small {
        margin: 0;
      }
      .hol-list {
        display: grid;
        gap: 4px;
        padding-top: 4px;
      }
      .hol-list > small {
        margin: 0 0 2px;
        font-weight: 700;
      }
      .hol-row {
        display: flex;
        justify-content: space-between;
        font-size: 12.5px;
        padding: 4px 0;
        border-top: 1px solid var(--edge);
      }
      .hol-row strong {
        font-size: 12.5px;
      }
      @media (max-width: 820px) {
        .cal-split {
          grid-template-columns: 1fr;
        }
        .cal-day {
          height: 42px;
        }
      }
    `,
  ],
})
export class HomeCalendarComponent implements OnInit, OnDestroy {
  private auth = inject(AuthService);
  private supabase = inject(SupabaseService);
  private store = new DiaryStore();
  private cloud = inject(PersonalCloudService);
  private clockTimer?: ReturnType<typeof setInterval>;

  weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  today = indiaDay();
  viewDay = indiaDay();
  selectedDay = indiaDay();
  hours = getLibraryHoursStatus();
  notes: Note[] = [];
  attendanceMap = new Map<string, AttendanceEntry>();
  formatTime12 = formatTime12;
  formatDuration = formatDuration;
  durationMinutes = durationMinutes;
  linked = false;
  marking = false;
  statusMsg = '';
  statusError = false;
  addingEvent = false;
  newTitle = '';
  newTime = '';
  savingEvent = false;
  getHoliday = getHoliday;

  async ngOnInit() {
    this.clockTimer = setInterval(() => {
      this.hours = getLibraryHoursStatus();
      this.today = indiaDay();
    }, 30000);
    const uid = this.auth.currentUserValue?.id;
    if (!uid) return;
    await Promise.all([this.loadAttendance(uid), this.loadEvents(uid)]);
  }

  ngOnDestroy() {
    if (this.clockTimer) clearInterval(this.clockTimer);
    void this.store.close().catch(() => {});
  }

  private async loadAttendance(uid: string) {
    const { data, error } = await this.supabase.supabase.rpc('library_self_summary');
    if (uid !== this.auth.currentUserValue?.id) return;
    if (!error && data?.member) {
      this.linked = true;
      const rows = (data.member.attendance ?? []) as AttendanceEntry[];
      this.attendanceMap = new Map(rows.map((r) => [String(r.date).slice(0, 10), r]));
    }
  }

  private async loadEvents(uid: string) {
    try {
      const rows = await this.store.read('account:' + uid);
      this.notes = rows.map((r) => r.note);
    } catch {
      this.notes = [];
    }
  }

  get days(): string[] {
    return monthDays(this.viewDay);
  }

  get offset(): number {
    return new Date(this.days[0]).getUTCDay() + 1;
  }

  get monthHolidays(): Holiday[] {
    return getHolidaysInMonth(this.viewDay.slice(0, 7));
  }

  get monthPresentCount(): number {
    const ym = this.viewDay.slice(0, 7);
    let count = 0;
    this.attendanceMap.forEach((_, date) => {
      if (date.startsWith(ym)) count++;
    });
    return count;
  }

  get monthEventsCount(): number {
    return this.days.reduce((sum, d) => sum + this.eventsForDay(d).length, 0);
  }

  eventsForDay(day: string): Note[] {
    return this.notes.filter(
      (n) => n.content.folder === 'notes' && n.content.schedule && occurs(n.content.schedule, day)
    );
  }

  move(delta: number) {
    this.viewDay = monthDays(this.viewDay, delta)[0];
  }

  goToday() {
    this.viewDay = this.today;
    this.selectedDay = this.today;
    this.statusMsg = '';
    this.statusError = false;
  }

  async markAttendance(day: string) {
    if (this.marking || !this.linked) return;
    this.hours = getLibraryHoursStatus();
    if (day !== this.today) {
      this.statusError = true;
      this.statusMsg = 'Self check-in is available for today only. Contact the library desk for past dates.';
      return;
    }
    if (!this.hours.isOpen) {
      this.statusError = true;
      this.statusMsg =
        'Attendance is allowed only during library hours (7:00 AM – 8:00 PM IST). Please try again when the library is open.';
      return;
    }
    this.marking = true;
    this.statusMsg = '';
    this.statusError = false;
    try {
      const { data, error } = await this.supabase.supabase.rpc('library_mark_my_attendance', {
        p_date: day,
      });
      if (error) {
        this.statusError = true;
        this.statusMsg =
          error.message?.includes('network') || error.message?.includes('fetch')
            ? 'Network issue while marking attendance. Check your connection and try again.'
            : 'Could not mark attendance right now. Please try again or contact the library desk.';
        return;
      }
      if (!data?.success) {
        this.statusError = true;
        this.statusMsg = data?.message || 'Could not mark attendance for this date.';
        return;
      }
      this.attendanceMap.set(day, {
        date: day,
        status: data.status || 'present',
        check_in_time: data.check_in_time,
        check_out_time: data.check_out_time,
      });
      this.statusError = false;
      this.statusMsg = data.already_marked
        ? 'Attendance was already marked for this date.'
        : 'Checked in successfully! Remember to check out when you leave.';
    } finally {
      this.marking = false;
    }
  }

  async markCheckOut(day: string) {
    if (this.marking || !this.linked || day !== this.today) return;
    this.marking = true;
    this.statusMsg = '';
    this.statusError = false;
    try {
      const { data, error } = await this.supabase.supabase.rpc('library_mark_my_checkout', {
        p_date: day,
      });
      if (error) {
        this.statusError = true;
        this.statusMsg = 'Could not mark check-out right now. Please try again.';
        return;
      }
      if (!data?.success) {
        this.statusError = true;
        this.statusMsg = data?.message || 'Could not mark check-out.';
        return;
      }
      const existing = this.attendanceMap.get(day);
      this.attendanceMap.set(day, {
        date: day,
        status: data.status || existing?.status || 'present',
        check_in_time: data.check_in_time || existing?.check_in_time,
        check_out_time: data.check_out_time,
      });
      this.statusError = false;
      this.statusMsg = data.already_checked_out
        ? 'Check-out was already marked for today.'
        : 'Checked out successfully!';
    } finally {
      this.marking = false;
    }
  }

  async saveEvent() {
    const uid = this.auth.currentUserValue?.id;
    const title = this.newTitle.trim();
    if (!uid || !title || this.savingEvent) return;
    this.savingEvent = true;
    try {
      const note: Note = {
        id: crypto.randomUUID(),
        mutation: crypto.randomUUID(),
        version: 1,
        updated: Date.now(),
        content: {
          format: 1,
          title,
          tags: '',
          color: '',
          pinned: false,
          folder: 'notes',
          blocks: [block()],
          schedule: { day: this.selectedDay, time: this.newTime, repeat: 'none', state: 'scheduled' },
        },
      };
      await this.store.write({ partition: 'account:' + uid, note, pending: false });
      void this.cloud.saveNoteToCloud(note);
      this.notes = [...this.notes, note];
      this.newTitle = '';
      this.newTime = '';
      this.addingEvent = false;
    } finally {
      this.savingEvent = false;
    }
  }
}
