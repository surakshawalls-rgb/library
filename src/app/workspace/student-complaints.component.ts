import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { LibraryService } from '../services/library.service';
import { SupabaseService } from '../services/supabase.service';

@Component({
  standalone: true,
  selector: 'sl-student-complaints',
  imports: [CommonModule, FormsModule, RouterLink],
  styleUrls: ['./pages.css'],
  template: `
    <main>
      <div class="sl-toolbar">
        <h1 class="sl-page-title">
          <span class="material-icons">report_problem</span>Lodge Complaint
        </h1>
        <a routerLink="/student/home" class="sl-icon-btn" title="Back to Home" aria-label="Back to Home">
          <span class="material-icons">arrow_back</span>
        </a>
      </div>

      <section class="tile comp-card">
        <div class="comp-info">
          <span class="material-icons">shield</span>
          <p>
            Help keep Suraksha Library quiet and respectful. Only library administrators can view
            submitted complaints.
          </p>
        </div>

        <form (ngSubmit)="submit()" class="comp-form">
          <label>
            Seat Number (Against) *
            <input
              type="number"
              name="seatNo"
              min="1"
              max="200"
              required
              placeholder="e.g. 12"
              [(ngModel)]="seatNo"
            />
          </label>

          <div class="type-group">
            <span class="type-label">Issue Type *</span>
            <div class="type-chips">
              <button
                *ngFor="let t of types"
                type="button"
                class="type-chip"
                [class.selected]="complaintType === t.value"
                (click)="complaintType = t.value"
              >
                <span class="material-icons">{{ t.icon }}</span>
                {{ t.value }}
              </button>
            </div>
          </div>

          <label>
            Description *
            <textarea
              name="description"
              rows="4"
              required
              maxlength="1000"
              placeholder="Describe what happened so the library team can take quick action…"
              [(ngModel)]="description"
            ></textarea>
            <small class="char-hint">{{ description.length }} / 1000</small>
          </label>

          <label class="anon-toggle">
            <input type="checkbox" name="anonymous" [(ngModel)]="anonymous" />
            <span>
              <strong>Submit anonymously</strong>
              <small>
                {{
                  anonymous
                    ? 'Your name and seat number will not be attached.'
                    : 'Your name (' + userName + (mySeat ? ', Seat #' + mySeat : '') + ') will be included for follow-up.'
                }}
              </small>
            </span>
          </label>

          <p class="comp-msg ok" role="status" *ngIf="successMsg">
            <span class="material-icons">check_circle</span>{{ successMsg }}
          </p>
          <p class="comp-msg err" role="alert" *ngIf="errorMsg">
            <span class="material-icons">error_outline</span>{{ errorMsg }}
          </p>

          <div class="comp-actions">
            <a routerLink="/student/home" class="cancel-link">Cancel</a>
            <button
              type="submit"
              class="primary"
              [disabled]="submitting || !isValid"
            >
              {{ submitting ? 'Submitting…' : 'Submit Complaint' }}
            </button>
          </div>
        </form>
      </section>
    </main>
  `,
  styles: [
    `
      .comp-info {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: 12px 14px;
        border-radius: 12px;
        background: var(--tint);
        color: var(--ink);
        margin-bottom: 18px;
      }
      .comp-info .material-icons {
        color: var(--accent);
        font-size: 20px;
        margin-top: 1px;
        flex-shrink: 0;
      }
      .comp-info p {
        margin: 0;
        font-size: 13px;
        color: var(--ink);
      }
      .comp-form {
        display: grid;
        gap: 14px;
      }
      .comp-form label {
        margin: 0;
      }
      .comp-form input[type='number'],
      .comp-form textarea {
        width: 100%;
        display: block;
        margin-top: 6px;
        padding: 10px 12px;
        border-radius: 10px;
        border: 1px solid var(--edge);
        background: var(--bg);
        color: var(--ink);
        box-sizing: border-box;
        font: inherit;
      }
      .comp-form input[type='number'] {
        max-width: 220px;
        min-height: 44px;
      }
      .type-label {
        display: block;
        font-size: 14px;
        font-weight: 600;
        margin-bottom: 8px;
        color: var(--ink);
      }
      .type-chips {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
        gap: 8px;
      }
      .type-chip {
        margin: 0;
        width: 100%;
        min-height: 44px;
        padding: 8px 12px;
        border-radius: 11px;
        border: 1px solid var(--edge);
        background: var(--bg);
        color: var(--ink);
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: 8px;
        font-size: 13px;
        font-weight: 600;
        text-align: left;
      }
      .type-chip .material-icons {
        font-size: 18px;
        color: var(--accent);
        flex-shrink: 0;
      }
      .type-chip.selected {
        border-color: #4f46e5;
        background: var(--tint);
        color: var(--accent);
      }
      .char-hint {
        margin: 4px 0 0;
        font-size: 11.5px;
        text-align: right;
        display: block;
      }
      .anon-toggle {
        display: flex !important;
        align-items: flex-start;
        gap: 10px;
        padding: 12px;
        border-radius: 12px;
        background: var(--bg);
        border: 1px solid var(--edge);
        cursor: pointer;
      }
      .anon-toggle input {
        margin-top: 2px;
        flex-shrink: 0;
      }
      .anon-toggle strong {
        font-size: 14px;
      }
      .anon-toggle small {
        margin: 2px 0 0;
        display: block;
        font-size: 12.5px;
      }
      .comp-msg {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0;
        padding: 10px 12px;
        border-radius: 10px;
        font-size: 13px;
        font-weight: 600;
      }
      .comp-msg.ok {
        background: rgba(16, 185, 129, 0.14);
        color: #047857;
      }
      .comp-msg.err {
        background: rgba(225, 29, 72, 0.12);
        color: #be123c;
      }
      .comp-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 12px;
        padding-top: 4px;
      }
      .comp-actions button {
        margin: 0;
      }
      .cancel-link {
        color: var(--muted);
        font-weight: 600;
        font-size: 14px;
        padding: 10px 12px;
      }
      @media (max-width: 520px) {
        .type-chips {
          grid-template-columns: 1fr 1fr;
        }
        .comp-form input[type='number'] {
          max-width: 100%;
        }
      }
    `,
  ],
})
export class StudentComplaintsComponent implements OnInit {
  private auth = inject(AuthService);
  private library = inject(LibraryService);
  private supabase = inject(SupabaseService);

  types = [
    { value: 'Making Noise', icon: 'volume_up' },
    { value: 'Talking on Phone', icon: 'phone_in_talk' },
    { value: 'Disturbing Others', icon: 'mood_bad' },
    { value: 'Not Following Rules', icon: 'warning_amber' },
    { value: 'Inappropriate Behavior', icon: 'block' },
    { value: 'Other', icon: 'help_outline' },
  ];

  seatNo: number | null = null;
  complaintType = 'Making Noise';
  description = '';
  anonymous = true;
  userName = this.auth.currentUserValue?.full_name || 'Student';
  mySeat?: number;
  submitting = false;
  successMsg = '';
  errorMsg = '';

  async ngOnInit() {
    const uid = this.auth.currentUserValue?.id;
    if (!uid) return;
    try {
      const { data } = await this.supabase.supabase.rpc('library_self_summary');
      if (data?.owner === uid && data?.member?.seat) {
        this.mySeat = data.member.seat;
      }
    } catch {
      // Optional enrichment only.
    }
  }

  get isValid(): boolean {
    return (
      this.seatNo !== null &&
      this.seatNo >= 1 &&
      !!this.complaintType &&
      this.description.trim().length > 0
    );
  }

  async submit() {
    if (!this.isValid || this.submitting) return;
    this.submitting = true;
    this.successMsg = '';
    this.errorMsg = '';
    try {
      const res = await this.library.lodgeComplaint({
        complaint_against_seat_no: Number(this.seatNo),
        complaint_type: this.complaintType,
        description: this.description.trim(),
        lodged_by_name: this.anonymous ? 'Anonymous' : this.userName,
        lodged_by_seat_no: this.anonymous ? undefined : this.mySeat,
      });
      if (!res.success) {
        this.errorMsg = 'Could not submit your complaint right now. Please try again or inform the desk.';
        return;
      }
      this.successMsg = 'Complaint submitted! Our admin team will review it shortly.';
      this.seatNo = null;
      this.description = '';
      this.complaintType = 'Making Noise';
    } catch {
      this.errorMsg = 'Could not submit your complaint right now. Please check your connection and try again.';
    } finally {
      this.submitting = false;
    }
  }
}
