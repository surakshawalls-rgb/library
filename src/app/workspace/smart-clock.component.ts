import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';

type ClockTab = 'stopwatch' | 'timer' | 'world' | 'exam';

interface LapEntry {
  number: number;
  splitMs: number;
  lapMs: number;
}

interface WorldZone {
  city: string;
  country: string;
  tz: string;
  badge: string;
}

interface ExamPreset {
  id: string;
  name: string;
  minutes: number;
  detail: string;
}

@Component({
  standalone: true,
  selector: 'sl-smart-clock',
  imports: [CommonModule, FormsModule],
  template: `
    <main class="clock-page" [class.focus-active]="focusMode && tab === 'exam'">
      <header class="clock-top" *ngIf="!(focusMode && tab === 'exam')">
        <h1 class="clock-title">
          <span class="material-icons">timer</span>
          Smart Clock
        </h1>
        <p class="clock-sub">Stopwatch, laps, countdown timer, world clock, and examination timer.</p>
      </header>

      <nav class="clock-tabs" role="tablist" aria-label="Clock tools" *ngIf="!(focusMode && tab === 'exam')">
        <button type="button" role="tab" [attr.aria-selected]="tab === 'stopwatch'" [class.active]="tab === 'stopwatch'" (click)="setTab('stopwatch')">
          <span class="material-icons">timer</span><span>Stopwatch</span>
        </button>
        <button type="button" role="tab" [attr.aria-selected]="tab === 'timer'" [class.active]="tab === 'timer'" (click)="setTab('timer')">
          <span class="material-icons">hourglass_bottom</span><span>Timer</span>
        </button>
        <button type="button" role="tab" [attr.aria-selected]="tab === 'world'" [class.active]="tab === 'world'" (click)="setTab('world')">
          <span class="material-icons">public</span><span>World Clock</span>
        </button>
        <button type="button" role="tab" [attr.aria-selected]="tab === 'exam'" [class.active]="tab === 'exam'" (click)="setTab('exam')">
          <span class="material-icons">school</span><span>Exam Timer</span>
        </button>
      </nav>

      <!-- STOPWATCH -->
      <section class="card" *ngIf="tab === 'stopwatch'">
        <div class="display-wrap">
          <div class="big-time mono">{{ formatMs(swElapsedMs) }}</div>
          <small class="hint">{{ swRunning ? 'Running…' : swElapsedMs > 0 ? 'Paused' : 'Ready to start' }}</small>
        </div>

        <div class="btn-row">
          <button type="button" class="btn primary" (click)="toggleStopwatch()">
            <span class="material-icons">{{ swRunning ? 'pause' : 'play_arrow' }}</span>
            {{ swRunning ? 'Pause' : swElapsedMs > 0 ? 'Resume' : 'Start' }}
          </button>
          <button type="button" class="btn secondary" [disabled]="!swRunning" (click)="recordLap()">
            <span class="material-icons">flag</span>
            Lap
          </button>
          <button type="button" class="btn ghost" [disabled]="swElapsedMs === 0 && !swRunning" (click)="resetStopwatch()">
            <span class="material-icons">refresh</span>
            Reset
          </button>
        </div>

        <div class="lap-box" *ngIf="laps.length">
          <div class="lap-head">
            <span>Lap</span>
            <span>Lap Time</span>
            <span>Total</span>
          </div>
          <div class="lap-row" *ngFor="let l of laps">
            <span class="lap-num">#{{ l.number }}</span>
            <span class="mono">+{{ formatMs(l.lapMs) }}</span>
            <span class="mono muted">{{ formatMs(l.splitMs) }}</span>
          </div>
        </div>
      </section>

      <!-- COUNTDOWN TIMER -->
      <section class="card" *ngIf="tab === 'timer'">
        <div class="display-wrap">
          <div class="big-time mono" [class.done]="timerDone">{{ formatTimer(timerRemainingSec) }}</div>
          <div class="progress-track" *ngIf="timerTotalSec > 0">
            <div class="progress-fill" [style.width.%]="timerProgress"></div>
          </div>
          <small class="hint done-text" *ngIf="timerDone">Time is up! Take a short break.</small>
          <small class="hint" *ngIf="!timerDone">{{ timerRunning ? 'Counting down…' : 'Choose a preset or enter time below' }}</small>
        </div>

        <div class="preset-row">
          <button type="button" class="chip" *ngFor="let m of timerPresets" (click)="applyTimerPreset(m)">
            {{ m === 25 ? '25m Focus' : m + 'm' }}
          </button>
        </div>

        <div class="time-inputs" *ngIf="!timerRunning">
          <label>Hours<input type="number" min="0" max="23" [(ngModel)]="inputHours" /></label>
          <label>Minutes<input type="number" min="0" max="59" [(ngModel)]="inputMinutes" /></label>
          <label>Seconds<input type="number" min="0" max="59" [(ngModel)]="inputSeconds" /></label>
        </div>

        <div class="btn-row">
          <button type="button" class="btn primary" (click)="toggleTimer()">
            <span class="material-icons">{{ timerRunning ? 'pause' : 'play_arrow' }}</span>
            {{ timerRunning ? 'Pause' : timerRemainingSec > 0 && !timerDone ? 'Resume' : 'Start' }}
          </button>
          <button type="button" class="btn ghost" (click)="resetTimer()">
            <span class="material-icons">refresh</span>
            Reset
          </button>
        </div>
      </section>

      <!-- WORLD CLOCK -->
      <section class="card" *ngIf="tab === 'world'">
        <div class="world-grid">
          <article class="world-card" *ngFor="let z of zones" [class.primary-zone]="z.tz === 'Asia/Kolkata'">
            <div class="world-top">
              <div>
                <strong>{{ z.city }}</strong>
                <small>{{ z.country }}</small>
              </div>
              <span class="zone-badge">{{ z.badge }}</span>
            </div>
            <div class="world-time mono">{{ formatZoneTime(z.tz) }}</div>
            <div class="world-date">{{ formatZoneDate(z.tz) }}</div>
          </article>
        </div>
      </section>

      <!-- EXAM TIMER -->
      <section class="card exam-card" *ngIf="tab === 'exam'">
        <div class="exam-head">
          <div>
            <strong>{{ selectedExamName }}</strong>
            <small>{{ examWarningText }}</small>
          </div>
          <button type="button" class="btn ghost sm" (click)="focusMode = !focusMode">
            <span class="material-icons">{{ focusMode ? 'fullscreen_exit' : 'fullscreen' }}</span>
            {{ focusMode ? 'Exit Focus' : 'Focus Mode' }}
          </button>
        </div>

        <div class="display-wrap">
          <div
            class="big-time mono"
            [class.warn]="examWarningLevel === 'warn'"
            [class.danger]="examWarningLevel === 'danger'"
            [class.done]="examDone"
          >
            {{ formatTimer(examRemainingSec) }}
          </div>
          <div class="progress-track" *ngIf="examTotalSec > 0">
            <div
              class="progress-fill"
              [class.warn]="examWarningLevel === 'warn'"
              [class.danger]="examWarningLevel === 'danger'"
              [style.width.%]="examProgress"
            ></div>
          </div>
          <small class="hint" *ngIf="examDone">Exam time completed! Stop writing and review your answers.</small>
        </div>

        <div class="exam-presets" *ngIf="!examRunning && !focusMode">
          <button
            type="button"
            class="exam-chip"
            *ngFor="let e of examPresets"
            [class.active]="selectedExamId === e.id"
            (click)="selectExam(e)"
          >
            <strong>{{ e.name }}</strong>
            <small>{{ e.detail }}</small>
          </button>
        </div>

        <div class="custom-exam" *ngIf="!examRunning && !focusMode">
          <label>
            Custom minutes
            <input type="number" min="5" max="360" [(ngModel)]="customExamMinutes" />
          </label>
          <button type="button" class="btn secondary sm" (click)="applyCustomExam()">Apply</button>
        </div>

        <div class="btn-row">
          <button type="button" class="btn primary" (click)="toggleExam()">
            <span class="material-icons">{{ examRunning ? 'pause' : 'play_arrow' }}</span>
            {{ examRunning ? 'Pause Exam' : examRemainingSec < examTotalSec && !examDone ? 'Resume' : 'Start Exam' }}
          </button>
          <button type="button" class="btn ghost" (click)="resetExam()">
            <span class="material-icons">refresh</span>
            Reset
          </button>
        </div>
      </section>
    </main>
  `,
  styles: [
    `
      :host { display: block; }
      .clock-page {
        max-width: 920px;
        margin: 0 auto;
        padding: clamp(14px, 3vw, 32px);
        color: var(--ink, #0f172a);
        box-sizing: border-box;
      }
      .clock-page.focus-active {
        max-width: 100%;
        min-height: calc(100dvh - 120px);
        display: grid;
        align-items: center;
      }
      .clock-top { margin-bottom: 14px; }
      .clock-title {
        display: flex;
        align-items: center;
        gap: 10px;
        margin: 0;
        font-size: clamp(22px, 3vw, 30px);
        font-weight: 800;
        letter-spacing: -0.02em;
      }
      .clock-title .material-icons { color: var(--accent, #4f46e5); font-size: 28px; }
      .clock-sub { margin: 4px 0 0; font-size: 14px; color: var(--muted, #475569); }

      .clock-tabs {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 8px;
        margin-bottom: 16px;
      }
      .clock-tabs button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-height: 44px;
        padding: 8px 10px;
        border-radius: 12px;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--surface, #fff);
        color: var(--muted, #475569);
        font: 700 13px var(--sl-font, Inter, system-ui, sans-serif);
        cursor: pointer;
        white-space: nowrap;
      }
      .clock-tabs button .material-icons { font-size: 18px; }
      .clock-tabs button.active {
        background: #4f46e5;
        border-color: #4f46e5;
        color: #fff;
      }

      .card {
        background: var(--surface, #fff);
        border: 1px solid var(--edge, #e2e8f0);
        border-radius: 18px;
        padding: clamp(16px, 3vw, 28px);
      }
      .display-wrap {
        text-align: center;
        padding: clamp(16px, 3vw, 32px) 8px;
      }
      .big-time {
        font-size: clamp(36px, 9vw, 68px);
        font-weight: 800;
        letter-spacing: -0.02em;
        color: var(--ink, #0f172a);
        line-height: 1.1;
      }
      .mono { font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
      .big-time.warn { color: #d97706; }
      .big-time.danger, .big-time.done { color: #e11d48; }
      .hint { display: block; margin-top: 8px; font-size: 13px; color: var(--muted, #64748b); }
      .done-text { color: #e11d48; font-weight: 700; }

      .progress-track {
        max-width: 440px;
        height: 8px;
        margin: 16px auto 0;
        border-radius: 999px;
        background: var(--bg, #f1f5f9);
        border: 1px solid var(--edge, #e2e8f0);
        overflow: hidden;
      }
      .progress-fill {
        height: 100%;
        background: #4f46e5;
        transition: width 250ms linear;
      }
      .progress-fill.warn { background: #f59e0b; }
      .progress-fill.danger { background: #e11d48; }

      .btn-row {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 10px;
        margin-top: 10px;
      }
      .btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        width: auto !important;
        min-height: 44px;
        margin: 0 !important;
        padding: 0 20px;
        border-radius: 12px;
        border: 1px solid transparent;
        font: 700 14px var(--sl-font, Inter, system-ui, sans-serif);
        cursor: pointer;
      }
      .btn.sm { min-height: 36px; padding: 0 12px; font-size: 12.5px; }
      .btn.primary { background: #4f46e5; color: #fff; }
      .btn.primary:hover { background: #4338ca; }
      .btn.secondary { background: var(--tint, #eef2ff); color: var(--accent, #4f46e5); }
      .btn.ghost { background: var(--bg, #f8fafc); color: var(--ink, #0f172a); border-color: var(--edge, #e2e8f0); }
      .btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .btn .material-icons { font-size: 20px; }

      .lap-box {
        margin-top: 22px;
        border-top: 1px solid var(--edge, #e2e8f0);
        padding-top: 12px;
        max-height: 280px;
        overflow-y: auto;
      }
      .lap-head, .lap-row {
        display: grid;
        grid-template-columns: 70px 1fr 1fr;
        gap: 8px;
        padding: 8px 6px;
        font-size: 13.5px;
        align-items: center;
      }
      .lap-head { font-weight: 700; color: var(--muted, #64748b); font-size: 12px; text-transform: uppercase; }
      .lap-row { border-top: 1px solid var(--edge, #e2e8f0); }
      .lap-num { font-weight: 700; color: var(--accent, #4f46e5); }
      .muted { color: var(--muted, #64748b); }

      .preset-row {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
        margin: 8px 0 16px;
      }
      .chip {
        min-height: 36px;
        padding: 0 14px;
        border-radius: 999px;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--bg, #f8fafc);
        color: var(--ink, #0f172a);
        font-weight: 600;
        font-size: 13px;
        cursor: pointer;
      }
      .chip:hover { border-color: #4f46e5; color: #4f46e5; }

      .time-inputs {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 100px));
        justify-content: center;
        gap: 10px;
        margin-bottom: 14px;
      }
      .time-inputs label, .custom-exam label {
        display: grid;
        gap: 4px;
        font-size: 12px;
        font-weight: 600;
        color: var(--muted, #475569);
        text-align: center;
      }
      .time-inputs input, .custom-exam input {
        min-height: 44px;
        border-radius: 10px;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--bg, #f8fafc);
        color: var(--ink, #0f172a);
        text-align: center;
        font: 700 16px ui-monospace, monospace;
        width: 100%;
        box-sizing: border-box;
      }

      .world-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
        gap: 12px;
      }
      .world-card {
        padding: 16px;
        border-radius: 14px;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--bg, #f8fafc);
      }
      .world-card.primary-zone {
        border-color: #4f46e5;
        background: var(--tint, #eef2ff);
      }
      .world-top {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 8px;
      }
      .world-top strong { display: block; font-size: 15px; color: var(--ink, #0f172a); }
      .world-top small { font-size: 12px; color: var(--muted, #64748b); }
      .zone-badge {
        font-size: 11px;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: 999px;
        background: var(--surface, #fff);
        color: var(--accent, #4f46e5);
        border: 1px solid var(--edge, #e2e8f0);
      }
      .world-time { font-size: 26px; font-weight: 800; margin: 12px 0 4px; color: var(--ink, #0f172a); }
      .world-date { font-size: 12.5px; color: var(--muted, #64748b); }

      .exam-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        padding-bottom: 12px;
        border-bottom: 1px solid var(--edge, #e2e8f0);
      }
      .exam-head strong { display: block; font-size: 16px; }
      .exam-head small { color: var(--muted, #64748b); font-size: 12.5px; }
      .exam-presets {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
        gap: 8px;
        margin: 10px 0 14px;
      }
      .exam-chip {
        text-align: left;
        padding: 10px 12px;
        border-radius: 12px;
        border: 1px solid var(--edge, #e2e8f0);
        background: var(--bg, #f8fafc);
        color: var(--ink, #0f172a);
        cursor: pointer;
      }
      .exam-chip strong { display: block; font-size: 13px; }
      .exam-chip small { color: var(--muted, #64748b); font-size: 12px; }
      .exam-chip.active {
        border-color: #4f46e5;
        background: var(--tint, #eef2ff);
        color: var(--accent, #4f46e5);
      }
      .custom-exam {
        display: flex;
        align-items: flex-end;
        justify-content: center;
        gap: 8px;
        margin-bottom: 14px;
      }
      .custom-exam label { width: 130px; text-align: left; }

      @media (max-width: 600px) {
        .clock-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .clock-tabs button { font-size: 12.5px; }
      }
    `,
  ],
})
export class SmartClockComponent implements OnInit, OnDestroy {
  tab: ClockTab = 'stopwatch';

  // Stopwatch
  swRunning = false;
  swElapsedMs = 0;
  private swStartAt = 0;
  private swTimer: number | null = null;
  laps: LapEntry[] = [];

  // Countdown Timer
  timerPresets = [5, 15, 25, 45, 60];
  inputHours = 0;
  inputMinutes = 25;
  inputSeconds = 0;
  timerTotalSec = 1500;
  timerRemainingSec = 1500;
  timerRunning = false;
  timerDone = false;
  private countdownTimer: number | null = null;

  // World Clock
  now = new Date();
  private worldTimer: number | null = null;
  zones: WorldZone[] = [
    { city: 'New Delhi / India', country: 'IST · Library Time', tz: 'Asia/Kolkata', badge: 'UTC+5:30' },
    { city: 'UTC', country: 'Coordinated Universal', tz: 'UTC', badge: 'UTC+0' },
    { city: 'London', country: 'United Kingdom', tz: 'Europe/London', badge: 'GMT/BST' },
    { city: 'New York', country: 'United States', tz: 'America/New_York', badge: 'ET' },
    { city: 'Dubai', country: 'UAE', tz: 'Asia/Dubai', badge: 'GST' },
    { city: 'Singapore', country: 'Singapore', tz: 'Asia/Singapore', badge: 'SGT' },
    { city: 'Tokyo', country: 'Japan', tz: 'Asia/Tokyo', badge: 'JST' },
  ];

  // Exam Timer
  examPresets: ExamPreset[] = [
    { id: 'upsc', name: 'UPSC Prelims', minutes: 120, detail: '2 hours' },
    { id: 'ssc', name: 'SSC CGL Tier-1', minutes: 60, detail: '1 hour' },
    { id: 'jee', name: 'JEE Main', minutes: 180, detail: '3 hours' },
    { id: 'neet', name: 'NEET UG', minutes: 200, detail: '3h 20m' },
    { id: 'bank', name: 'Banking Prelims', minutes: 60, detail: '1 hour' },
  ];
  selectedExamId = 'upsc';
  selectedExamName = 'UPSC Prelims';
  customExamMinutes = 90;
  examTotalSec = 7200;
  examRemainingSec = 7200;
  examRunning = false;
  examDone = false;
  focusMode = false;
  private examTimer: number | null = null;

  ngOnInit() {
    this.worldTimer = window.setInterval(() => {
      this.now = new Date();
    }, 1000);
  }

  ngOnDestroy() {
    if (this.swTimer) window.clearInterval(this.swTimer);
    if (this.countdownTimer) window.clearInterval(this.countdownTimer);
    if (this.worldTimer) window.clearInterval(this.worldTimer);
    if (this.examTimer) window.clearInterval(this.examTimer);
  }

  setTab(t: ClockTab) {
    this.tab = t;
    if (t !== 'exam') this.focusMode = false;
  }

  // ---------- Stopwatch ----------
  toggleStopwatch() {
    if (this.swRunning) {
      if (this.swTimer) window.clearInterval(this.swTimer);
      this.swTimer = null;
      this.swElapsedMs = Date.now() - this.swStartAt;
      this.swRunning = false;
    } else {
      this.swStartAt = Date.now() - this.swElapsedMs;
      this.swRunning = true;
      this.swTimer = window.setInterval(() => {
        this.swElapsedMs = Date.now() - this.swStartAt;
      }, 37);
    }
  }

  recordLap() {
    if (!this.swRunning) return;
    const split = Date.now() - this.swStartAt;
    const prev = this.laps.length ? this.laps[0].splitMs : 0;
    this.laps = [{ number: this.laps.length + 1, splitMs: split, lapMs: split - prev }, ...this.laps];
  }

  resetStopwatch() {
    if (this.swTimer) window.clearInterval(this.swTimer);
    this.swTimer = null;
    this.swRunning = false;
    this.swElapsedMs = 0;
    this.laps = [];
  }

  formatMs(ms: number): string {
    const totalCs = Math.floor(Math.max(0, ms) / 10);
    const cs = totalCs % 100;
    const totalSec = Math.floor(totalCs / 100);
    const sec = totalSec % 60;
    const totalMin = Math.floor(totalSec / 60);
    const min = totalMin % 60;
    const hr = Math.floor(totalMin / 60);
    const pad = (n: number) => String(n).padStart(2, '0');
    return hr > 0 ? `${pad(hr)}:${pad(min)}:${pad(sec)}.${pad(cs)}` : `${pad(min)}:${pad(sec)}.${pad(cs)}`;
  }

  // ---------- Countdown Timer ----------
  get timerProgress(): number {
    if (this.timerTotalSec <= 0) return 0;
    return Math.min(100, Math.max(0, ((this.timerTotalSec - this.timerRemainingSec) / this.timerTotalSec) * 100));
  }

  applyTimerPreset(minutes: number) {
    this.pauseTimer();
    this.inputHours = Math.floor(minutes / 60);
    this.inputMinutes = minutes % 60;
    this.inputSeconds = 0;
    this.timerTotalSec = minutes * 60;
    this.timerRemainingSec = minutes * 60;
    this.timerDone = false;
  }

  toggleTimer() {
    if (this.timerRunning) {
      this.pauseTimer();
      return;
    }
    if (this.timerRemainingSec <= 0 || this.timerDone) {
      const sec =
        Math.max(0, Math.floor(Number(this.inputHours) || 0)) * 3600 +
        Math.max(0, Math.floor(Number(this.inputMinutes) || 0)) * 60 +
        Math.max(0, Math.floor(Number(this.inputSeconds) || 0));
      if (sec <= 0) return;
      this.timerTotalSec = sec;
      this.timerRemainingSec = sec;
      this.timerDone = false;
    }
    this.timerRunning = true;
    this.countdownTimer = window.setInterval(() => {
      if (this.timerRemainingSec <= 1) {
        this.timerRemainingSec = 0;
        this.timerDone = true;
        this.pauseTimer();
        this.beep();
      } else {
        this.timerRemainingSec -= 1;
      }
    }, 1000);
  }

  private pauseTimer() {
    if (this.countdownTimer) window.clearInterval(this.countdownTimer);
    this.countdownTimer = null;
    this.timerRunning = false;
  }

  resetTimer() {
    this.pauseTimer();
    const sec =
      Math.max(0, Math.floor(Number(this.inputHours) || 0)) * 3600 +
      Math.max(0, Math.floor(Number(this.inputMinutes) || 0)) * 60 +
      Math.max(0, Math.floor(Number(this.inputSeconds) || 0));
    this.timerTotalSec = sec || 1500;
    this.timerRemainingSec = this.timerTotalSec;
    this.timerDone = false;
  }

  formatTimer(totalSec: number): string {
    const s = Math.max(0, Math.floor(totalSec));
    const hr = Math.floor(s / 3600);
    const min = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return hr > 0 ? `${pad(hr)}:${pad(min)}:${pad(sec)}` : `${pad(min)}:${pad(sec)}`;
  }

  // ---------- World Clock ----------
  formatZoneTime(tz: string): string {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(this.now);
  }

  formatZoneDate(tz: string): string {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: tz,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(this.now);
  }

  // ---------- Exam Timer ----------
  get examProgress(): number {
    if (this.examTotalSec <= 0) return 0;
    return Math.min(100, Math.max(0, ((this.examTotalSec - this.examRemainingSec) / this.examTotalSec) * 100));
  }

  get examWarningLevel(): 'ok' | 'warn' | 'danger' {
    if (this.examRemainingSec <= 300) return 'danger';
    if (this.examRemainingSec <= 1800) return 'warn';
    return 'ok';
  }

  get examWarningText(): string {
    if (this.examDone) return 'Exam finished';
    if (this.examRemainingSec <= 300) return 'Final 5 minutes — review your answers!';
    if (this.examRemainingSec <= 600) return '10 minutes remaining';
    if (this.examRemainingSec <= 1800) return '30 minutes remaining — pace yourself';
    return `${Math.round(this.examTotalSec / 60)} min total · Alerts at 30m, 10m & 5m`;
  }

  selectExam(e: ExamPreset) {
    this.pauseExam();
    this.selectedExamId = e.id;
    this.selectedExamName = e.name;
    this.examTotalSec = e.minutes * 60;
    this.examRemainingSec = this.examTotalSec;
    this.examDone = false;
  }

  applyCustomExam() {
    const mins = Math.min(360, Math.max(5, Math.floor(Number(this.customExamMinutes) || 60)));
    this.pauseExam();
    this.selectedExamId = 'custom';
    this.selectedExamName = `Custom Exam (${mins} min)`;
    this.examTotalSec = mins * 60;
    this.examRemainingSec = this.examTotalSec;
    this.examDone = false;
  }

  toggleExam() {
    if (this.examRunning) {
      this.pauseExam();
      return;
    }
    if (this.examRemainingSec <= 0) {
      this.examRemainingSec = this.examTotalSec;
      this.examDone = false;
    }
    this.examRunning = true;
    this.examTimer = window.setInterval(() => {
      if (this.examRemainingSec <= 1) {
        this.examRemainingSec = 0;
        this.examDone = true;
        this.pauseExam();
        this.beep();
      } else {
        this.examRemainingSec -= 1;
        if (this.examRemainingSec === 1800 || this.examRemainingSec === 600 || this.examRemainingSec === 300) {
          this.beep(520, 0.18);
        }
      }
    }, 1000);
  }

  private pauseExam() {
    if (this.examTimer) window.clearInterval(this.examTimer);
    this.examTimer = null;
    this.examRunning = false;
  }

  resetExam() {
    this.pauseExam();
    this.examRemainingSec = this.examTotalSec;
    this.examDone = false;
  }

  private beep(freq = 780, duration = 0.45) {
    try {
      const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
      osc.stop(ctx.currentTime + duration);
    } catch {
      // Ignore if audio context is blocked by autoplay policy
    }
  }
}
