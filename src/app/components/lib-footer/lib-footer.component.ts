import { Component, Input, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { AuthService, landing } from '../../services/auth.service';

@Component({
  selector: 'app-lib-footer',
  standalone: true,
  imports: [CommonModule, MatIconModule, RouterLink],
  template: `
    <footer class="compact-footer" *ngIf="compact; else fullFooter">
      <div class="compact-inner">
        <span class="compact-brand">
          <img src="/icon.png" alt="" />
          <span>© {{ currentYear }} Suraksha Library</span>
        </span>
        <nav class="compact-links" aria-label="Footer">
          <a [routerLink]="workspaceHome" *ngIf="auth.isLoggedIn">Workspace</a>
          <a [routerLink]="auth.canEdit() ? '/admin/resources' : '/student/resources'" *ngIf="auth.isLoggedIn">Resources</a>
          <a [routerLink]="auth.canEdit() ? '/admin/payments' : '/student/fees'" *ngIf="auth.isLoggedIn">
            {{ auth.canEdit() ? 'Payments' : 'Fees' }}
          </a>
          <a routerLink="/library">Library Info</a>
        </nav>
      </div>
    </footer>
    <ng-template #fullFooter>
    <footer class="lib-footer">
      <div class="footer-inner">

        <div class="footer-brand">
          <div class="brand-logo">
            <mat-icon>menu_book</mat-icon>
          </div>
          <div class="brand-text">
            <span class="brand-name">Suraksha Library</span>
            <span class="brand-tag">Premium Study Environment</span>
          </div>
        </div>

        <div class="footer-links">
          <a routerLink="/library" class="footer-link">Library information</a>
          <a *ngIf="auth.isLoggedIn" [routerLink]="workspaceHome" class="footer-link">My workspace</a>
          <a *ngIf="!auth.isLoggedIn" routerLink="/login" class="footer-link">Sign in</a>
          <a routerLink="/library/resources" class="footer-link">Library resources</a>
        </div>

        <div class="footer-contact">
          <div class="contact-row">
            <mat-icon>location_on</mat-icon>
            <span>Near Union Bank, Mishra Bhawan, Mahajuda, Suriyawan, Bhadohi 221404</span>
          </div>
          <div class="contact-row">
            <mat-icon>schedule</mat-icon>
            <span>Open 7 AM – 8 PM · Every day</span>
          </div>
          <div class="contact-row">
            <mat-icon>phone</mat-icon>
            <span>+91 9506629814 &nbsp;·&nbsp; +91 8090272727</span>
          </div>
        </div>

      </div>

      <div class="footer-bottom">
        <span>© {{ currentYear }} Suraksha Library · All rights reserved</span>
      </div>
    </footer>
    </ng-template>
  `,
  styles: [`
    .lib-footer {
      background: var(--sl-hero, linear-gradient(135deg, #0f172a 0%, #1e1b4b 55%, #312e81 100%));
      color: rgba(255, 255, 255, 0.75);
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      margin-top: 0;
      border-top: 1px solid rgba(255, 255, 255, 0.07);
    }

    .footer-inner {
      max-width: 1400px;
      margin: 0 auto;
      padding: 40px 40px 28px;
      display: grid;
      grid-template-columns: auto 1fr auto;
      gap: 40px;
      align-items: start;
    }

    /* Brand */
    .footer-brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .brand-logo {
      width: 44px;
      height: 44px;
      background: rgba(16, 185, 129, 0.18);
      border: 1px solid rgba(16, 185, 129, 0.35);
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .brand-logo mat-icon {
      color: #10b981;
      font-size: 22px;
      width: 22px;
      height: 22px;
    }
    .brand-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .brand-name {
      font-family: var(--sl-font, Inter, "Noto Sans Devanagari", system-ui, -apple-system, "Segoe UI", sans-serif);
      font-size: 1rem;
      font-weight: 800;
      color: #ffffff;
      letter-spacing: -0.01em;
      white-space: nowrap;
    }
    .brand-tag {
      font-size: 0.72rem;
      color: rgba(255, 255, 255, 0.45);
      white-space: nowrap;
    }

    /* Links */
    .footer-links {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 16px;
      align-items: center;
      justify-content: center;
    }
    .footer-link {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: rgba(255, 255, 255, 0.6);
      text-decoration: none;
      font-size: 0.82rem;
      font-weight: 500;
      padding: 5px 10px;
      border-radius: 8px;
      transition: all 0.2s ease;
    }
    .footer-link mat-icon {
      font-size: 15px;
      width: 15px;
      height: 15px;
      line-height: 15px;
    }
    .footer-link:hover {
      color: #10b981;
      background: rgba(16, 185, 129, 0.1);
    }

    /* Disabled nav links (admin-only pages - students see but can't use) */
    .footer-link--disabled {
      opacity: 0.35;
      cursor: not-allowed;
      pointer-events: auto;
    }
    .footer-link--disabled:hover {
      color: rgba(255, 255, 255, 0.6);
      background: transparent;
    }
    .footer-link--disabled .lock-icon {
      font-size: 12px;
      width: 12px;
      height: 12px;
      line-height: 12px;
      color: rgba(255, 255, 255, 0.4);
      margin-left: 2px;
    }

    /* Student-only quick links */
    .student-links-divider {
      width: 1px;
      height: 18px;
      background: rgba(255, 255, 255, 0.15);
      margin: 0 4px;
      align-self: center;
    }
    .footer-link--student {
      color: rgba(16, 185, 129, 0.8);
      border: 1px solid rgba(16, 185, 129, 0.2);
    }
    .footer-link--student:hover {
      color: #10b981;
      background: rgba(16, 185, 129, 0.12);
      border-color: rgba(16, 185, 129, 0.4);
    }
    .footer-link--refresh {
      background: none;
      cursor: pointer;
      font-family: inherit;
    }

    /* Contact */
    .footer-contact {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .contact-row {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      font-size: 0.78rem;
      color: rgba(255, 255, 255, 0.5);
      line-height: 1.4;
    }
    .contact-row mat-icon {
      font-size: 14px;
      width: 14px;
      height: 14px;
      line-height: 14px;
      color: #10b981;
      margin-top: 1px;
      flex-shrink: 0;
    }

    /* Compact workspace footer */
    .compact-footer {
      border-top: 1px solid var(--edge, var(--sl-border, #e2e8f0));
      background: var(--surface, var(--sl-surface, #ffffff));
      color: var(--muted, var(--sl-muted, #64748b));
      font-family: var(--sl-font, Inter, system-ui, sans-serif);
      padding: 12px clamp(16px, 3vw, 32px);
    }
    .compact-inner {
      max-width: 1280px;
      margin: 0 auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px 20px;
      font-size: 13px;
    }
    .compact-brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-weight: 600;
      color: var(--ink, var(--sl-ink, #0f172a));
    }
    .compact-brand img {
      width: 22px;
      height: 22px;
      border-radius: 6px;
    }
    .compact-links {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 16px;
      align-items: center;
    }
    .compact-links a {
      color: var(--muted, var(--sl-muted, #64748b));
      font-weight: 500;
      text-decoration: none;
      padding: 4px 2px;
    }
    .compact-links a:hover {
      color: var(--accent, var(--sl-primary, #4f46e5));
      text-decoration: underline;
    }

    /* Bottom bar */
    .footer-bottom {
      border-top: 1px solid rgba(255, 255, 255, 0.07);
      padding: 14px 40px;
      text-align: center;
      font-size: 0.75rem;
      color: rgba(255, 255, 255, 0.3);
      max-width: 100%;
    }

    /* Responsive */
    @media (max-width: 900px) {
      .footer-inner {
        grid-template-columns: 1fr;
        gap: 24px;
        padding: 28px 20px 20px;
      }
      .footer-links { justify-content: flex-start; }
      .footer-bottom { padding: 12px 20px; }
    }
  `]
})
export class LibFooterComponent {
  readonly auth = inject(AuthService);
  @Input() compact = false;
  currentYear = new Date().getFullYear();

  get workspaceHome(): string {
    return landing(this.auth.currentUserValue);
  }

}
