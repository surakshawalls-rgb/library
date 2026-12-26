import { CommonModule } from '@angular/common';
import { Component, Inject, OnInit } from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { addDays, format, getDaysInMonth, parseISO, startOfDay } from 'date-fns';
import { LibrarySeat, LibraryService } from '../../services/library.service';
import { AuthService } from '../../services/auth.service';

export interface RegistrationDialogData {
  seat?: LibrarySeat | null;
  canViewPersonalDetails: boolean;
  mode?: 'seat_registration' | 'public_request';
  title?: string;
  submitLabel?: string;
  allowExistingStudentLookup?: boolean;
}

export interface RegistrationResult {
  name: string;
  mobile: string;
  emergency_contact: string;
  emergency_contact_name: string;
  address: string;
  dob: Date | null;
  gender: 'Male' | 'Female';
  startDate: Date;
  endDate: Date;
  registration_fee_paid: number;
  notes: string;
  selectedShift: 'full_time' | 'first_half' | 'second_half';
  feeAmount: number;
  paymentMode: 'cash' | 'upi' | 'card';
  isPaymentReceived: boolean;
  preferredOnlinePayment?: 'razorpay' | null;
}

type PaymentChoice = 'razorpay' | 'upi' | 'cash' | 'card';

@Component({
  selector: 'app-registration-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  template: `
    <div class="pro-modal" [attr.data-theme]="activeTheme">
      <header class="pro-head">
        <div class="pro-brand">
          <img src="/icon.png" alt="Suraksha Library" />
          <div>
            <h2>{{ dialogTitle }}</h2>
            <p>
              {{
                isPublicRequestMode
                  ? 'Apply online in under a minute · Admin verifies & assigns your seat'
                  : 'Create or link a student record for this seat'
              }}
            </p>
          </div>
        </div>
        <button type="button" class="close-btn" (click)="onCancel()" aria-label="Close">
          <mat-icon>close</mat-icon>
        </button>
      </header>

      <form [formGroup]="registrationForm" class="pro-layout" (ngSubmit)="onSubmit()">
        <!-- LEFT COLUMN: Applicant details -->
        <div class="pro-main">
          <div class="block-title">
            <span class="step-num">1</span>
            <h3>Applicant information</h3>
          </div>

          <div class="fields">
            <div class="field span-2">
              <label for="reg-name">Full name <b>*</b></label>
              <div class="input-icon">
                <mat-icon>person_outline</mat-icon>
                <input
                  id="reg-name"
                  type="text"
                  formControlName="name"
                  placeholder="Enter full name"
                  autocomplete="name"
                />
              </div>
              <small class="err" *ngIf="invalid('name')">Full name is required.</small>
            </div>

            <div class="field" *ngIf="data.canViewPersonalDetails">
              <label for="reg-mobile">Mobile number <b>*</b></label>
              <div class="input-icon">
                <mat-icon>call</mat-icon>
                <input
                  id="reg-mobile"
                  type="tel"
                  maxlength="10"
                  inputmode="numeric"
                  formControlName="mobile"
                  placeholder="10-digit mobile"
                  autocomplete="tel"
                />
              </div>
              <small class="err" *ngIf="invalid('mobile')">Enter a valid 10-digit mobile number.</small>
            </div>

            <div class="field" *ngIf="data.canViewPersonalDetails">
              <label for="reg-dob">Date of birth</label>
              <input id="reg-dob" type="date" formControlName="dobStr" />
            </div>

            <div class="field" *ngIf="data.canViewPersonalDetails">
              <label for="reg-ec">Emergency contact</label>
              <div class="input-icon">
                <mat-icon>shield</mat-icon>
                <input
                  id="reg-ec"
                  type="tel"
                  maxlength="10"
                  inputmode="numeric"
                  formControlName="emergency_contact"
                  placeholder="10-digit mobile"
                />
              </div>
              <small class="err" *ngIf="invalid('emergency_contact')">Must be exactly 10 digits.</small>
            </div>

            <div class="field" *ngIf="data.canViewPersonalDetails">
              <label for="reg-ecn">Guardian name</label>
              <input
                id="reg-ecn"
                type="text"
                formControlName="emergency_contact_name"
                placeholder="Parent or guardian"
              />
            </div>

            <div class="field span-2">
              <span class="lbl">Gender</span>
              <div class="segmented">
                <button
                  type="button"
                  [class.active]="registrationForm.get('gender')?.value === 'Male'"
                  (click)="registrationForm.patchValue({ gender: 'Male' })"
                >
                  Male
                </button>
                <button
                  type="button"
                  [class.active]="registrationForm.get('gender')?.value === 'Female'"
                  (click)="registrationForm.patchValue({ gender: 'Female' })"
                >
                  Female
                </button>
              </div>
            </div>

            <div class="field span-2" *ngIf="data.canViewPersonalDetails">
              <label for="reg-addr">Address <b>*</b></label>
              <textarea
                id="reg-addr"
                rows="2"
                formControlName="address"
                placeholder="House / street, village or locality, city"
              ></textarea>
              <small class="err" *ngIf="invalid('address')">Address is required.</small>
            </div>

            <div class="field span-2" *ngIf="data.canViewPersonalDetails">
              <label for="reg-notes">Notes (optional)</label>
              <input
                id="reg-notes"
                type="text"
                formControlName="notes"
                placeholder="Preferred seat, exam goal, or timing notes"
              />
            </div>
          </div>
        </div>

        <!-- RIGHT COLUMN: Stripe-style Plan & Payment Summary -->
        <aside class="pro-side">
          <div class="block-title">
            <span class="step-num">2</span>
            <h3>Plan &amp; payment</h3>
          </div>

          <div class="shift-row">
            <button
              *ngIf="isShiftAvailable('full_time')"
              type="button"
              class="shift-opt"
              [class.active]="registrationForm.get('selectedShift')?.value === 'full_time'"
              (click)="selectShift('full_time')"
            >
              <strong>Full Day</strong>
              <span>₹450/mo</span>
            </button>
            <button
              *ngIf="isShiftAvailable('first_half')"
              type="button"
              class="shift-opt"
              [class.active]="registrationForm.get('selectedShift')?.value === 'first_half'"
              (click)="selectShift('first_half')"
            >
              <strong>Morning</strong>
              <span>₹250/mo</span>
            </button>
            <button
              *ngIf="isShiftAvailable('second_half')"
              type="button"
              class="shift-opt"
              [class.active]="registrationForm.get('selectedShift')?.value === 'second_half'"
              (click)="selectShift('second_half')"
            >
              <strong>Evening</strong>
              <span>₹250/mo</span>
            </button>
          </div>

          <div class="fields compact">
            <div class="field">
              <label for="reg-start">Start date <b>*</b></label>
              <input id="reg-start" type="date" formControlName="startDateStr" />
            </div>
            <div class="field">
              <label for="reg-end">End date <b>*</b></label>
              <input id="reg-end" type="date" formControlName="endDateStr" />
            </div>
            <div class="field">
              <label for="reg-fee">Seat fee (₹) <b>*</b></label>
              <input id="reg-fee" type="number" min="1" formControlName="feeAmount" />
            </div>
            <div class="field">
              <label for="reg-rfee">Reg. fee (₹)</label>
              <input id="reg-rfee" type="number" min="0" formControlName="registration_fee_paid" />
            </div>
          </div>

          <div class="field">
            <span class="lbl">Payment method</span>
            <div class="pay-list">
              <button
                type="button"
                class="pay-opt"
                [class.active]="paymentChoice === 'razorpay'"
                (click)="selectPayment('razorpay')"
              >
                <span class="radio"></span>
                <mat-icon>verified_user</mat-icon>
                <span class="pay-copy">
                  <strong>Online · Razorpay</strong>
                  <small>UPI, Cards, Net banking</small>
                </span>
                <em class="secure-pill">Secure</em>
              </button>

              <button
                type="button"
                class="pay-opt"
                [class.active]="paymentChoice === 'upi'"
                (click)="selectPayment('upi')"
              >
                <span class="radio"></span>
                <mat-icon>qr_code_2</mat-icon>
                <span class="pay-copy">
                  <strong>UPI at Desk</strong>
                  <small>Pay directly to library</small>
                </span>
              </button>

              <button
                type="button"
                class="pay-opt"
                [class.active]="paymentChoice === 'cash'"
                (click)="selectPayment('cash')"
              >
                <span class="radio"></span>
                <mat-icon>payments</mat-icon>
                <span class="pay-copy">
                  <strong>Cash</strong>
                  <small>Pay at library counter</small>
                </span>
              </button>

              <button
                type="button"
                class="pay-opt"
                [class.active]="paymentChoice === 'card'"
                (click)="selectPayment('card')"
              >
                <span class="radio"></span>
                <mat-icon>credit_card</mat-icon>
                <span class="pay-copy">
                  <strong>Card</strong>
                  <small>Debit or credit card</small>
                </span>
              </button>
            </div>
          </div>

          <div class="field" *ngIf="!isPublicRequestMode">
            <span class="lbl">Seat fee received today?</span>
            <div class="segmented" *ngIf="paymentChoice !== 'razorpay'">
              <button
                type="button"
                [class.active]="registrationForm.get('isPaymentReceived')?.value === true"
                (click)="registrationForm.patchValue({ isPaymentReceived: true })"
              >
                Paid
              </button>
              <button
                type="button"
                [class.active]="registrationForm.get('isPaymentReceived')?.value === false"
                (click)="registrationForm.patchValue({ isPaymentReceived: false })"
              >
                Pending
              </button>
            </div>
            <div class="online-pending-pill" *ngIf="paymentChoice === 'razorpay'">
              <mat-icon>bolt</mat-icon>
              <span>Marked pending until Razorpay confirms payment capture.</span>
            </div>
          </div>

          <div class="summary-card">
            <div class="sum-row"><span>Seat fee</span><span>₹{{ seatFeeAmount }}</span></div>
            <div class="sum-row" *ngIf="regFeeAmount > 0">
              <span>Registration fee</span><span>₹{{ regFeeAmount }}</span>
            </div>
            <div class="sum-total">
              <span>Total payable</span>
              <strong>₹{{ totalAmount }}</strong>
            </div>
          </div>

          <p class="rzp-note" *ngIf="paymentChoice === 'razorpay'">
            <mat-icon>lock</mat-icon>
            {{
              isPublicRequestMode
                ? 'Online checkout activates after verification by the library team. No card details are stored here.'
                : 'Razorpay Checkout opens right after registering this seat so payment can be collected securely.'
            }}
          </p>

          <button
            type="submit"
            class="btn-primary-pro"
            [disabled]="registrationForm.invalid || saving"
          >
            <mat-spinner diameter="16" *ngIf="saving"></mat-spinner>
            <mat-icon *ngIf="!saving">{{ paymentChoice === 'razorpay' ? 'lock' : 'check_circle' }}</mat-icon>
            {{ saving ? 'Submitting…' : submitButtonLabel }}
          </button>
          <button type="button" class="btn-ghost-pro" (click)="onCancel()">Cancel</button>
        </aside>
      </form>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        font-family: var(--sl-font, Inter, 'Noto Sans Devanagari', system-ui, sans-serif);
      }
      * {
        box-sizing: border-box;
      }

      .pro-modal {
        --m-surface: #ffffff;
        --m-side: #f8fafc;
        --m-input: #ffffff;
        --m-ink: #0f172a;
        --m-muted: #64748b;
        --m-label: #334155;
        --m-edge: #e2e8f0;
        --m-input-edge: #cbd5e1;
        --m-seg: #f1f5f9;
        --m-tint: #eef2ff;
        --m-tint-edge: #c7d2fe;
        --m-accent: #4f46e5;
        --m-accent-text: #4f46e5;
        --m-icon: #64748b;
        --m-placeholder: #94a3b8;
        --m-hover: #e2e8f0;
        color-scheme: light;
        display: flex;
        flex-direction: column;
        width: 100%;
        max-height: 90dvh;
        background: var(--m-surface);
        color: var(--m-ink);
        overflow: hidden;
      }

      .pro-modal[data-theme='dark'] {
        --m-surface: #0f172a;
        --m-side: #111827;
        --m-input: #1e293b;
        --m-ink: #f8fafc;
        --m-muted: #94a3b8;
        --m-label: #cbd5e1;
        --m-edge: #334155;
        --m-input-edge: #475569;
        --m-seg: #1e293b;
        --m-tint: rgba(99, 102, 241, 0.22);
        --m-tint-edge: rgba(129, 140, 248, 0.5);
        --m-accent: #6366f1;
        --m-accent-text: #a5b4fc;
        --m-icon: #94a3b8;
        --m-placeholder: #64748b;
        --m-hover: #1e293b;
        color-scheme: dark;
      }

      /* Refined compact header */
      .pro-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 14px 22px;
        background: var(--m-surface);
        border-bottom: 1px solid var(--m-edge);
        flex-shrink: 0;
      }
      .pro-brand {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }
      .pro-brand img {
        width: 38px;
        height: 38px;
        border-radius: 10px;
        flex-shrink: 0;
      }
      .pro-head h2 {
        margin: 0;
        font-size: 17px;
        font-weight: 800;
        letter-spacing: -0.02em;
        color: var(--m-ink);
      }
      .pro-head p {
        margin: 1px 0 0;
        font-size: 12px;
        color: var(--m-muted);
      }
      .close-btn {
        width: 36px;
        height: 36px;
        min-width: 36px;
        min-height: 36px;
        padding: 0;
        border-radius: 10px;
        border: 1px solid var(--m-edge);
        background: var(--m-side);
        color: var(--m-muted);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
      }
      .close-btn:hover {
        background: var(--m-tint);
        color: var(--m-accent-text);
        border-color: var(--m-tint-edge);
      }

      /* Two-column Stripe/Razorpay style body */
      .pro-layout {
        display: grid;
        grid-template-columns: 1.25fr 0.95fr;
        overflow-y: auto;
        flex: 1;
        min-height: 0;
      }

      .pro-main {
        padding: 20px 22px;
        background: var(--m-surface);
      }

      .pro-side {
        padding: 20px 22px;
        background: var(--m-side);
        border-left: 1px solid var(--m-edge);
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .block-title {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 14px;
      }
      .pro-side .block-title {
        margin-bottom: 2px;
      }
      .step-num {
        width: 22px;
        height: 22px;
        border-radius: 50%;
        background: var(--m-accent);
        color: #ffffff;
        font-size: 12px;
        font-weight: 700;
        display: grid;
        place-items: center;
        flex-shrink: 0;
      }
      .block-title h3 {
        margin: 0;
        font-size: 14px;
        font-weight: 700;
        color: var(--m-ink);
      }

      .fields {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
      }
      .fields.compact {
        gap: 10px;
      }
      .span-2 {
        grid-column: 1 / -1;
      }

      .field {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .field label,
      .lbl {
        font-size: 12px;
        font-weight: 600;
        color: var(--m-label);
        margin: 0;
      }
      .field label b {
        color: #ef4444;
      }

      .input-icon {
        position: relative;
        display: flex;
        align-items: center;
      }
      .input-icon mat-icon {
        position: absolute;
        left: 11px;
        font-size: 17px;
        width: 17px;
        height: 17px;
        color: var(--m-placeholder);
        pointer-events: none;
      }
      .input-icon input {
        padding-left: 36px;
      }

      input,
      textarea {
        width: 100%;
        min-height: 40px;
        padding: 9px 12px;
        border-radius: 10px;
        border: 1px solid var(--m-input-edge);
        background: var(--m-input);
        color: var(--m-ink);
        font: 500 13.5px var(--sl-font, Inter, system-ui, sans-serif);
        transition: border-color 140ms ease, box-shadow 140ms ease;
      }
      textarea {
        min-height: 62px;
        resize: vertical;
        line-height: 1.4;
      }
      input::placeholder,
      textarea::placeholder {
        color: var(--m-placeholder);
        font-weight: 400;
      }
      input:focus,
      textarea:focus {
        outline: none;
        border-color: var(--m-accent);
        box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.22);
      }
      .err {
        font-size: 11px;
        color: #f87171;
        font-weight: 500;
      }

      /* Segmented control */
      .segmented {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        padding: 3px;
        background: var(--m-seg);
        border: 1px solid var(--m-edge);
        border-radius: 10px;
        gap: 3px;
      }
      .segmented button {
        min-height: 34px;
        border: 0;
        border-radius: 8px;
        background: transparent;
        color: var(--m-muted);
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        transition: background 140ms ease, color 140ms ease;
      }
      .segmented button.active {
        background: var(--m-surface);
        color: var(--m-accent-text);
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.16);
      }

      .online-pending-pill {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 9px 11px;
        border-radius: 10px;
        background: rgba(245, 158, 11, 0.12);
        border: 1px solid rgba(245, 158, 11, 0.34);
        color: #b45309;
        font-size: 12px;
        font-weight: 600;
        line-height: 1.35;
      }
      .pro-modal[data-theme='dark'] .online-pending-pill {
        color: #fcd34d;
      }
      .online-pending-pill mat-icon {
        font-size: 17px;
        width: 17px;
        height: 17px;
        flex-shrink: 0;
      }

      /* Shift selector */
      .shift-row {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px;
      }
      .shift-opt {
        display: grid;
        gap: 2px;
        padding: 10px 8px;
        border-radius: 11px;
        border: 1.5px solid var(--m-edge);
        background: var(--m-surface);
        color: var(--m-ink);
        text-align: center;
        cursor: pointer;
        transition: border-color 140ms ease, background 140ms ease;
      }
      .shift-opt strong {
        font-size: 12.5px;
      }
      .shift-opt span {
        font-size: 11px;
        color: var(--m-muted);
        font-weight: 600;
      }
      .shift-opt.active {
        border-color: var(--m-accent);
        background: var(--m-tint);
      }
      .shift-opt.active strong,
      .shift-opt.active span {
        color: var(--m-accent-text);
      }

      /* Radio-style Payment rows */
      .pay-list {
        display: grid;
        gap: 6px;
      }
      .pay-opt {
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: 10px;
        width: 100%;
        padding: 9px 11px;
        border-radius: 11px;
        border: 1.5px solid var(--m-edge);
        background: var(--m-surface);
        color: var(--m-ink);
        text-align: left;
        cursor: pointer;
        transition: border-color 140ms ease, background 140ms ease;
      }
      .pay-opt:hover {
        border-color: var(--m-tint-edge);
      }
      .pay-opt.active {
        border-color: var(--m-accent);
        background: var(--m-tint);
      }
      .radio {
        width: 15px;
        height: 15px;
        border-radius: 50%;
        border: 2px solid var(--m-input-edge);
        flex-shrink: 0;
        position: relative;
      }
      .pay-opt.active .radio {
        border-color: var(--m-accent);
      }
      .pay-opt.active .radio::after {
        content: '';
        position: absolute;
        inset: 2px;
        border-radius: 50%;
        background: var(--m-accent);
      }
      .pay-opt mat-icon {
        font-size: 18px;
        width: 18px;
        height: 18px;
        color: var(--m-icon);
        flex-shrink: 0;
      }
      .pay-opt.active mat-icon {
        color: var(--m-accent-text);
      }
      .pay-copy {
        display: grid;
        min-width: 0;
      }
      .pay-copy strong {
        font-size: 12.5px;
        line-height: 1.25;
      }
      .pay-copy small {
        font-size: 11px;
        color: var(--m-muted);
      }
      .secure-pill {
        margin-left: auto;
        font-style: normal;
        font-size: 10px;
        font-weight: 700;
        padding: 2px 7px;
        border-radius: 999px;
        background: rgba(16, 185, 129, 0.16);
        color: #047857;
      }
      .pro-modal[data-theme='dark'] .secure-pill {
        color: #6ee7b7;
      }

      /* Summary & CTAs */
      .summary-card {
        background: var(--m-surface);
        border: 1px solid var(--m-edge);
        border-radius: 12px;
        padding: 12px 14px;
        display: grid;
        gap: 6px;
      }
      .sum-row {
        display: flex;
        justify-content: space-between;
        font-size: 12.5px;
        color: var(--m-label);
      }
      .sum-total {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        padding-top: 8px;
        border-top: 1px dashed var(--m-input-edge);
        font-size: 13px;
        font-weight: 700;
        color: var(--m-ink);
      }
      .sum-total strong {
        font-size: 20px;
        color: var(--m-accent-text);
      }

      .rzp-note {
        display: flex;
        align-items: flex-start;
        gap: 6px;
        margin: 0;
        font-size: 11px;
        line-height: 1.4;
        color: var(--m-muted);
      }
      .rzp-note mat-icon {
        font-size: 14px;
        width: 14px;
        height: 14px;
        color: #10b981;
        flex-shrink: 0;
        margin-top: 1px;
      }

      .btn-primary-pro {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        width: 100%;
        min-height: 44px;
        border: 0;
        border-radius: 12px;
        background: var(--m-accent);
        color: #ffffff;
        font-size: 14px;
        font-weight: 700;
        cursor: pointer;
        box-shadow: 0 4px 14px rgba(79, 70, 229, 0.28);
        transition: background 140ms ease, transform 140ms ease;
      }
      .btn-primary-pro:hover:not(:disabled) {
        filter: brightness(1.06);
        transform: translateY(-1px);
      }
      .btn-primary-pro:disabled {
        opacity: 0.55;
        cursor: not-allowed;
        box-shadow: none;
      }
      .btn-primary-pro mat-icon {
        font-size: 17px;
        width: 17px;
        height: 17px;
      }

      .btn-ghost-pro {
        width: 100%;
        min-height: 36px;
        border: 0;
        border-radius: 10px;
        background: transparent;
        color: var(--m-muted);
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
      }
      .btn-ghost-pro:hover {
        background: var(--m-hover);
        color: var(--m-ink);
      }

      @media (max-width: 780px) {
        .pro-layout {
          grid-template-columns: 1fr;
        }
        .pro-side {
          border-left: 0;
          border-top: 1px solid var(--m-edge);
        }
        .pro-head {
          padding: 12px 14px;
        }
        .pro-main,
        .pro-side {
          padding: 16px 14px;
        }
        .fields {
          grid-template-columns: 1fr;
        }
      }
    `,
  ],
})
export class RegistrationDialogComponent implements OnInit {
  registrationForm!: FormGroup;
  saving = false;
  paymentChoice: PaymentChoice = 'razorpay';

  constructor(
    private fb: FormBuilder,
    public dialogRef: MatDialogRef<RegistrationDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: RegistrationDialogData,
    private libraryService: LibraryService,
    private authService: AuthService
  ) {}

  get activeTheme(): 'light' | 'dark' {
    const pref = this.authService.currentUserValue?.profile.theme;
    if (pref === 'dark' || pref === 'light') return pref;
    const docTheme = typeof document !== 'undefined' ? document.documentElement.getAttribute('data-theme') : null;
    if (docTheme === 'dark' || docTheme === 'light') return docTheme;
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  get isPublicRequestMode(): boolean {
    return this.data.mode === 'public_request';
  }

  get dialogTitle(): string {
    if (this.data.title) return this.data.title.replace(/^[^\w]+/, '').trim();
    if (this.isPublicRequestMode) return 'Register for Library Membership';
    if (this.data.seat?.seat_no) return `Register Student — Seat ${this.data.seat.seat_no}`;
    return 'Register Student';
  }

  get submitButtonLabel(): string {
    if (this.data.submitLabel) return this.data.submitLabel.replace(/^[^\w]+/, '').trim();
    if (this.isPublicRequestMode) return 'Submit Request';
    return this.paymentChoice === 'razorpay' ? 'Register & Pay Online' : 'Register Student';
  }

  get seatFeeAmount(): number {
    return Math.max(0, Number(this.registrationForm?.get('feeAmount')?.value || 0));
  }

  get regFeeAmount(): number {
    return Math.max(0, Number(this.registrationForm?.get('registration_fee_paid')?.value || 0));
  }

  get totalAmount(): number {
    return this.seatFeeAmount + this.regFeeAmount;
  }

  invalid(controlName: string): boolean {
    const c = this.registrationForm.get(controlName);
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  private shouldLookupExistingStudent(): boolean {
    if (typeof this.data.allowExistingStudentLookup === 'boolean') {
      return this.data.allowExistingStudentLookup;
    }
    return !this.isPublicRequestMode;
  }

  ngOnInit() {
    const today = startOfDay(new Date());
    const endDate = addDays(today, getDaysInMonth(today) - 1);

    let defaultShift: 'full_time' | 'first_half' | 'second_half' = 'full_time';
    const seat = this.data.seat;
    if (seat?.first_half_student_id && !seat.second_half_student_id) {
      defaultShift = 'second_half';
    } else if (seat?.second_half_student_id && !seat.first_half_student_id) {
      defaultShift = 'first_half';
    }

    this.paymentChoice = this.isPublicRequestMode ? 'razorpay' : 'cash';

    this.registrationForm = this.fb.group({
      name: ['', Validators.required],
      mobile: [
        this.data.canViewPersonalDetails ? '' : 'N/A',
        this.data.canViewPersonalDetails
          ? [Validators.required, Validators.pattern(/^[0-9]{10}$/)]
          : [],
      ],
      emergency_contact: [
        '',
        (control: any) => {
          const value = control.value;
          if (!value || value.trim() === '') return null;
          return /^[0-9]{10}$/.test(value) ? null : { pattern: true };
        },
      ],
      emergency_contact_name: [''],
      address: [
        this.data.canViewPersonalDetails ? '' : 'N/A',
        this.data.canViewPersonalDetails ? Validators.required : [],
      ],
      dobStr: [''],
      gender: ['Male'],
      startDateStr: [format(today, 'yyyy-MM-dd'), Validators.required],
      endDateStr: [format(endDate, 'yyyy-MM-dd'), Validators.required],
      registration_fee_paid: [0],
      notes: [''],
      selectedShift: [defaultShift],
      feeAmount: [defaultShift === 'full_time' ? 450 : 250, [Validators.required, Validators.min(1)]],
      paymentMode: [this.paymentChoice === 'razorpay' ? 'upi' : this.paymentChoice],
      isPaymentReceived: [!this.isPublicRequestMode],
    });

    this.registrationForm.get('startDateStr')?.valueChanges.subscribe((startStr) => {
      if (typeof startStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(startStr)) {
        const start = parseISO(startStr);
        if (!Number.isNaN(start.getTime())) {
          const nextEnd = addDays(start, getDaysInMonth(start) - 1);
          this.registrationForm.patchValue(
            { endDateStr: format(nextEnd, 'yyyy-MM-dd') },
            { emitEvent: false }
          );
        }
      }
    });

    if (this.shouldLookupExistingStudent()) {
      this.registrationForm.get('mobile')?.valueChanges.subscribe(async (mobile) => {
        if (mobile && mobile.length === 10 && /^[0-9]{10}$/.test(mobile)) {
          try {
            const existing = await this.libraryService.getStudentByMobile(mobile);
            if (existing) {
              this.registrationForm.patchValue(
                {
                  name: existing.name || '',
                  emergency_contact: existing.emergency_contact || '',
                  emergency_contact_name: existing.emergency_contact_name || '',
                  address: existing.address || '',
                  dobStr: existing.dob ? existing.dob.slice(0, 10) : '',
                  gender: existing.gender || 'Male',
                  notes: existing.notes || '',
                },
                { emitEvent: false }
              );
            }
          } catch {
            // Silent fallback so manual entry always works.
          }
        }
      });
    }
  }

  selectShift(shift: 'full_time' | 'first_half' | 'second_half'): void {
    this.registrationForm.patchValue({
      selectedShift: shift,
      feeAmount: shift === 'full_time' ? 450 : 250,
    });
  }

  selectPayment(choice: PaymentChoice): void {
    this.paymentChoice = choice;
    this.registrationForm.patchValue({
      paymentMode: choice === 'razorpay' ? 'upi' : choice,
      ...(choice === 'razorpay' ? { isPaymentReceived: false } : {}),
    });
  }

  isShiftAvailable(shift: 'full_time' | 'first_half' | 'second_half'): boolean {
    const seat = this.data.seat;
    if (!seat) return true;
    if (shift === 'full_time') {
      return !seat.full_time_student_id && !seat.first_half_student_id && !seat.second_half_student_id;
    }
    if (shift === 'first_half') {
      return !seat.full_time_student_id && !seat.first_half_student_id;
    }
    return !seat.full_time_student_id && !seat.second_half_student_id;
  }

  onCancel(): void {
    this.dialogRef.close();
  }

  onSubmit(): void {
    if (this.registrationForm.invalid) {
      this.registrationForm.markAllAsTouched();
      return;
    }
    const v = this.registrationForm.value;
    const rawNotes = String(v.notes || '').trim();
    const notes =
      this.paymentChoice === 'razorpay' && !rawNotes.includes('Razorpay')
        ? [rawNotes, 'Preferred payment: Online (Razorpay)'].filter(Boolean).join(' · ')
        : rawNotes;

    const result: RegistrationResult = {
      name: v.name,
      mobile: v.mobile,
      emergency_contact: v.emergency_contact || '',
      emergency_contact_name: v.emergency_contact_name || '',
      address: v.address,
      dob: v.dobStr ? parseISO(v.dobStr) : null,
      gender: v.gender,
      startDate: parseISO(v.startDateStr),
      endDate: parseISO(v.endDateStr),
      registration_fee_paid: Number(v.registration_fee_paid || 0),
      notes,
      selectedShift: v.selectedShift,
      feeAmount: Number(v.feeAmount),
      paymentMode: this.paymentChoice === 'razorpay' ? 'upi' : this.paymentChoice,
      isPaymentReceived: !!v.isPaymentReceived,
      preferredOnlinePayment: this.paymentChoice === 'razorpay' ? 'razorpay' : null,
    };
    this.dialogRef.close(result);
  }
}
