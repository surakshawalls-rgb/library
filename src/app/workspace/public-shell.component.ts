import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LibFooterComponent } from '../components/lib-footer/lib-footer.component';

@Component({
  standalone: true,
  selector: 'sl-public-shell',
  imports: [CommonModule, RouterLink, RouterLinkActive, RouterOutlet, LibFooterComponent],
  template: `
    <div class="pub-shell">
      <header class="pub-header">
        <a routerLink="/library" class="pub-brand">
          <img src="/icon.png" alt="Suraksha Library" />
          <span>Suraksha Library<small>Free Study Tools</small></span>
        </a>
        <nav class="pub-nav" aria-label="Public tools">
          <a routerLink="/library" [routerLinkActiveOptions]="{ exact: true }" routerLinkActive="active">Home</a>
          <a routerLink="/library/calendar" routerLinkActive="active">Calendar</a>
          <a routerLink="/library/diary" routerLinkActive="active">Diary</a>
          <a routerLink="/library/calculator" routerLinkActive="active">Calculator</a>
          <a routerLink="/library/clock" routerLinkActive="active">Clock</a>
          <a routerLink="/library/games" routerLinkActive="active">Games</a>
          <a routerLink="/library/utilities" routerLinkActive="active">Utilities</a>
          <a routerLink="/library/resources" routerLinkActive="active">Resources</a>
        </nav>
        <div class="pub-actions">
          <a routerLink="/login" class="pub-signin">Sign In</a>
        </div>
      </header>
      <main class="pub-content">
        <router-outlet></router-outlet>
      </main>
      <app-lib-footer [compact]="true"></app-lib-footer>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .pub-shell {
        min-height: 100dvh;
        display: flex;
        flex-direction: column;
        background: #f8fafc;
        color: #0f172a;
        font: 15px/1.5 var(--sl-font, Inter, system-ui, sans-serif);
        --bg: #f8fafc;
        --surface: #ffffff;
        --ink: #0f172a;
        --muted: #475569;
        --edge: #e2e8f0;
        --accent: #4f46e5;
        --tint: #eef2ff;
      }
      .pub-header {
        position: sticky;
        top: 0;
        z-index: 90;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: calc(10px + env(safe-area-inset-top)) clamp(12px, 3vw, 28px) 10px;
        background: #ffffff;
        border-bottom: 1px solid #e2e8f0;
        flex-wrap: wrap;
      }
      .pub-brand {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        text-decoration: none;
        color: #0f172a;
        font-weight: 800;
        font-size: 16px;
        margin-right: auto;
      }
      .pub-brand img {
        width: 38px;
        height: 38px;
        border-radius: 10px;
      }
      .pub-brand small {
        display: block;
        font-weight: 500;
        font-size: 11px;
        color: #64748b;
      }
      .pub-nav {
        display: flex;
        align-items: center;
        gap: 4px;
        overflow-x: auto;
        max-width: 100%;
      }
      .pub-nav a {
        text-decoration: none;
        color: #475569;
        font-weight: 600;
        font-size: 13px;
        padding: 8px 12px;
        border-radius: 10px;
        white-space: nowrap;
        min-height: 38px;
        display: inline-flex;
        align-items: center;
      }
      .pub-nav a:hover,
      .pub-nav a.active {
        background: #eef2ff;
        color: #4f46e5;
      }
      .pub-signin {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-height: 40px;
        padding: 0 16px;
        border-radius: 10px;
        background: #4f46e5;
        color: #ffffff;
        text-decoration: none;
        font-weight: 700;
        font-size: 13px;
        white-space: nowrap;
      }
      .pub-signin:hover {
        background: #4338ca;
      }
      .pub-content {
        flex: 1;
        width: 100%;
        padding: 12px clamp(8px, 2vw, 24px) 24px;
        box-sizing: border-box;
      }
      @media (max-width: 720px) {
        .pub-nav {
          order: 3;
          width: 100%;
          justify-content: flex-start;
          flex-wrap: wrap;
          gap: 4px 6px;
          padding-top: 6px;
          border-top: 1px solid #f1f5f9;
        }
        .pub-nav a {
          padding: 6px 10px;
          font-size: 12.5px;
          min-height: 34px;
          flex-shrink: 0;
        }
      }
    `,
  ],
})
export class PublicShellComponent {}
