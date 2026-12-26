import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { SupabaseService } from '../services/supabase.service';

interface SeatAvailability {
  seat_no: number;
  full_day_occupied: boolean;
  morning_occupied: boolean;
  evening_occupied: boolean;
}

type SeatFilter = 'all' | 'free_full' | 'free_morning' | 'free_evening';

@Component({
  standalone: true,
  selector: 'sl-student-seats',
  imports: [CommonModule, RouterLink],
  styleUrls: ['./pages.css'],
  template: `
    <main>
      <div class="sl-toolbar">
        <div class="sl-chips" *ngIf="!loading && !unavailable && seats.length; else seatTitle">
          <span class="sl-chip neutral" title="Total seats"><span class="material-icons">event_seat</span>{{ seats.length }}</span>
          <span class="sl-chip ok" title="Free full day"><span class="material-icons">chair</span>{{ countFree('full') }}</span>
          <span class="sl-chip ok" title="Free morning"><span class="material-icons">wb_sunny</span>{{ countFree('morning') }}</span>
          <span class="sl-chip ok" title="Free evening"><span class="material-icons">nights_stay</span>{{ countFree('evening') }}</span>
        </div>
        <ng-template #seatTitle>
          <h1 class="sl-page-title"><span class="material-icons">event_seat</span>Seats</h1>
        </ng-template>
        <div class="sl-icon-actions">
          <a routerLink="/library" class="sl-icon-btn primary" title="Request admission" aria-label="Request admission">
            <span class="material-icons">how_to_reg</span>
          </a>
        </div>
      </div>

      <section class="tile" *ngIf="mySeat !== null">
        <strong>Your assigned seat: Seat {{ mySeat }}</strong>
        <small *ngIf="myShift">{{ myShift }} shift</small>
      </section>

      <div class="filter-bar" *ngIf="seats.length">
        <button
          *ngFor="let f of filters"
          type="button"
          [class.primary]="filter === f.key"
          (click)="filter = f.key"
        >
          {{ f.label }}
        </button>
      </div>

      <section class="tile" *ngIf="loading">
        <p>Loading seat availability…</p>
      </section>

      <section class="tile" *ngIf="!loading && unavailable">
        <h2>Seat availability is temporarily unavailable</h2>
        <p>
          We are unable to load live seat availability right now. Please try again shortly
          or contact the library desk for open seats.
        </p>
        <div class="member-links">
          <a routerLink="/library">Register for Membership →</a>
          <a routerLink="/student/home">← Back to home</a>
        </div>
      </section>

      <section class="tile" *ngIf="!loading && !unavailable && !filteredSeats.length">
        <p>No seats match the selected filter.</p>
      </section>

      <div class="seat-grid" *ngIf="!loading && !unavailable && filteredSeats.length">
        <article
          class="seat-card"
          *ngFor="let s of filteredSeats"
          [class.mine]="s.seat_no === mySeat"
          [class.full]="isFullyOccupied(s)"
        >
          <div class="seat-head">
            <strong>Seat {{ s.seat_no }}</strong>
            <span class="pill" *ngIf="s.seat_no === mySeat">Your seat</span>
            <span class="pill free" *ngIf="s.seat_no !== mySeat && !isFullyOccupied(s)">Open</span>
            <span class="pill busy" *ngIf="s.seat_no !== mySeat && isFullyOccupied(s)">Full</span>
          </div>
          <div class="shift-list">
            <span [class.taken]="s.full_day_occupied">Full day · {{ s.full_day_occupied ? 'Booked' : 'Free' }}</span>
            <span [class.taken]="s.full_day_occupied || s.morning_occupied">
              Morning · {{ s.full_day_occupied || s.morning_occupied ? 'Booked' : 'Free' }}
            </span>
            <span [class.taken]="s.full_day_occupied || s.evening_occupied">
              Evening · {{ s.full_day_occupied || s.evening_occupied ? 'Booked' : 'Free' }}
            </span>
          </div>
        </article>
      </div>
    </main>
  `,
  styles: [
    `
      .summary-row {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
        gap: 12px;
        margin-bottom: 18px;
      }
      .kpi {
        background: var(--surface);
        border: 1px solid var(--edge);
        border-radius: 14px;
        padding: 14px 16px;
        display: grid;
        gap: 4px;
      }
      .kpi span {
        font-size: 12px;
        color: var(--muted);
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      .kpi strong {
        font-size: 24px;
        color: var(--ink);
      }
      .kpi.ok strong {
        color: #10b981;
      }
      .filter-bar {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 16px;
      }
      .filter-bar button {
        margin: 0;
      }
      .seat-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
        gap: 12px;
      }
      .seat-card {
        background: var(--surface);
        border: 1px solid var(--edge);
        border-radius: 14px;
        padding: 14px;
        display: grid;
        gap: 10px;
      }
      .seat-card.mine {
        border: 2px solid #4f46e5;
        background: var(--tint);
      }
      .seat-card.full {
        opacity: 0.78;
      }
      .seat-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 6px;
      }
      .seat-head strong {
        font-size: 15px;
      }
      .pill {
        font-size: 11px;
        font-weight: 700;
        padding: 3px 8px;
        border-radius: 999px;
        background: #4f46e5;
        color: #fff;
      }
      .pill.free {
        background: rgba(16, 185, 129, 0.14);
        color: #047857;
      }
      .pill.busy {
        background: rgba(239, 68, 68, 0.12);
        color: #b91c1c;
      }
      .shift-list {
        display: grid;
        gap: 4px;
        font-size: 12px;
        color: #047857;
        font-weight: 600;
      }
      .shift-list .taken {
        color: var(--muted);
        font-weight: 500;
      }
    `,
  ],
})
export class StudentSeatsComponent implements OnInit {
  private supabase = inject(SupabaseService);
  private auth = inject(AuthService);

  seats: SeatAvailability[] = [];
  loading = true;
  unavailable = false;
  filter: SeatFilter = 'all';
  mySeat: number | null = null;
  myShift: string | null = null;

  filters: { key: SeatFilter; label: string }[] = [
    { key: 'all', label: 'All seats' },
    { key: 'free_full', label: 'Full day free' },
    { key: 'free_morning', label: 'Morning free' },
    { key: 'free_evening', label: 'Evening free' },
  ];

  async ngOnInit() {
    const uid = this.auth.currentUserValue?.id;
    const [availRes, selfRes] = await Promise.all([
      this.supabase.supabase.rpc('library_seat_availability'),
      this.supabase.supabase.rpc('library_self_summary'),
    ]);
    if (uid !== this.auth.currentUserValue?.id) return;

    this.loading = false;
    if (!selfRes.error && selfRes.data?.member) {
      this.mySeat = selfRes.data.member.seat ?? null;
      this.myShift = selfRes.data.member.shift ?? null;
    }

    if (availRes.error || !Array.isArray(availRes.data)) {
      this.unavailable = true;
      return;
    }
    this.seats = availRes.data as SeatAvailability[];
  }

  isFullyOccupied(s: SeatAvailability): boolean {
    return s.full_day_occupied || (s.morning_occupied && s.evening_occupied);
  }

  countFree(kind: 'full' | 'morning' | 'evening'): number {
    if (kind === 'full') return this.seats.filter((s) => !s.full_day_occupied && !s.morning_occupied && !s.evening_occupied).length;
    if (kind === 'morning') return this.seats.filter((s) => !s.full_day_occupied && !s.morning_occupied).length;
    return this.seats.filter((s) => !s.full_day_occupied && !s.evening_occupied).length;
  }

  get filteredSeats(): SeatAvailability[] {
    if (this.filter === 'free_full') {
      return this.seats.filter((s) => !s.full_day_occupied && !s.morning_occupied && !s.evening_occupied);
    }
    if (this.filter === 'free_morning') {
      return this.seats.filter((s) => !s.full_day_occupied && !s.morning_occupied);
    }
    if (this.filter === 'free_evening') {
      return this.seats.filter((s) => !s.full_day_occupied && !s.evening_occupied);
    }
    return this.seats;
  }
}
