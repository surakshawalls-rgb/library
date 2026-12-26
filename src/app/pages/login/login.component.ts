import { Component, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { landing, AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, RouterLink],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css']
})
export class LoginComponent {

  email = '';
  password = '';
  loading = false;
  errorMessage = '';

  constructor(
    public authService: AuthService,
    private router: Router, private route: ActivatedRoute,
    private cdr: ChangeDetectorRef
  ) {

  }

  private validateLoginForm(): string | null {
    const email = this.email.trim();
    const password = this.password;

    if (!email && !password) {
      return 'Enter your email address and password to continue.';
    }

    if (!email) {
      return 'Enter your email address to continue.';
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return 'Enter a valid email address, for example name@example.com.';
    }

    if (!password) {
      return 'Enter your password to continue.';
    }

    return null;
  }

  async onLogin() {
    const validationMessage = this.validateLoginForm();

    if (validationMessage) {
      this.errorMessage = validationMessage;
      this.cdr.detectChanges();
      return;
    }

    this.email = this.email.trim().toLowerCase();

    this.loading = true;
    this.errorMessage = '';
    this.cdr.detectChanges();

    try {
      const result = await this.authService.login(
        this.email,
        this.password
      );

      if (result.success) {
        this.redirectBasedOnRole();
      } else {
        this.errorMessage =
          result.error ||
          'Login failed. Please check your credentials.';

        this.cdr.detectChanges();
      }
    } catch (error: any) {
      this.errorMessage =
        error.message ||
        'An unexpected error occurred. Please try again.';

      this.cdr.detectChanges();
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
    }
  }

  private redirectBasedOnRole(): void {
    const target = this.route.snapshot.queryParamMap.get('next') || '';
    const user = this.authService.currentUserValue;
    const home = landing(user);
    const prefix = this.authService.canEdit() ? '/admin/' : '/student/';
    const needsOnboarding = !this.authService.canEdit() && !user?.profile.name;
    const allowed = !needsOnboarding && target.startsWith(prefix) && !target.startsWith('//');
    void this.router.navigateByUrl(allowed ? target : home, { replaceUrl: true });
  }
}