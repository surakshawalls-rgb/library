import { CommonModule, Location } from '@angular/common';
import {
  ApplicationRef,
  ChangeDetectorRef,
  Component,
  NgZone,
  OnDestroy,
  OnInit,
  inject,
} from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router, RouterOutlet } from '@angular/router';
import { App as CapApp } from '@capacitor/app';
import { Capacitor, PluginListenerHandle } from '@capacitor/core';

const ROOT_ROUTES = new Set([
  '/',
  '/library',
  '/login',
  '/student',
  '/student/home',
  '/student/onboarding',
  '/admin',
  '/admin/dashboard',
]);

declare global {
  interface Window {
    SurakshaExit?: {
      confirmExit: () => void;
    };
  }
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet],
  templateUrl: './app.html',
  styleUrls: ['./app.css'],
})
export class AppComponent implements OnInit, OnDestroy {
  private router = inject(Router);
  private location = inject(Location);
  private dialogs = inject(MatDialog);
  private zone = inject(NgZone);
  private cdr = inject(ChangeDetectorRef);
  private appRef = inject(ApplicationRef);
  private backHandle?: PluginListenerHandle;

  showExitConfirm = false;

  async ngOnInit() {
    if (!Capacitor.isNativePlatform()) return;
    this.backHandle = await CapApp.addListener('backButton', ({ canGoBack }) => {
      this.zone.run(() => this.handleBackButton(canGoBack));
    });
  }

  ngOnDestroy() {
    void this.backHandle?.remove();
  }

  private currentPath(): string {
    const raw = this.router.url || window.location.pathname || '/';
    return raw.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  }

  private showExitPrompt() {
    if (window.SurakshaExit?.confirmExit) {
      window.SurakshaExit.confirmExit();
      return;
    }
    this.showExitConfirm = true;
    this.cdr.markForCheck();
    this.cdr.detectChanges();
    try {
      this.appRef.tick();
    } catch {
      // Ignore if tick is already running
    }
  }

  private handleBackButton(canGoBack: boolean) {
    // 1. If web exit modal is open, dismiss it on Back.
    if (this.showExitConfirm) {
      this.showExitConfirm = false;
      this.cdr.detectChanges();
      return;
    }

    // 2. If any Material dialog is open, close the topmost dialog first.
    if (this.dialogs.openDialogs.length > 0) {
      this.dialogs.openDialogs[this.dialogs.openDialogs.length - 1].close();
      return;
    }

    // 3. On root/landing screens (or when there is no history), ask before exiting.
    const path = this.currentPath();
    if (ROOT_ROUTES.has(path) || !canGoBack) {
      this.showExitPrompt();
      return;
    }

    // 4. Otherwise navigate back inside the app.
    this.location.back();
  }

  cancelExit() {
    this.showExitConfirm = false;
    this.cdr.detectChanges();
  }

  confirmExit() {
    this.showExitConfirm = false;
    this.cdr.detectChanges();
    void CapApp.exitApp();
  }
}
