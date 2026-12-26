import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, NavigationEnd, ActivatedRoute, RouterLink } from '@angular/router';
import { filter, distinctUntilChanged } from 'rxjs/operators';
import { MatIconModule } from '@angular/material/icon';

interface Breadcrumb {
  label: string;
  url: string;
  icon?: string;
}

@Component({
  selector: 'app-breadcrumb',
  standalone: true,
  imports: [CommonModule, MatIconModule, RouterLink],
  template: `
    <nav class="breadcrumb-container" aria-label="Breadcrumb">
      <ol class="breadcrumb">
        <li class="breadcrumb-item" *ngFor="let crumb of breadcrumbs; let last = last">
          <a 
            *ngIf="!last" 
            [routerLink]="crumb.url" 
            class="breadcrumb-link"
            [attr.aria-current]="last ? 'page' : null">
            <mat-icon *ngIf="crumb.icon" class="breadcrumb-icon">{{ crumb.icon }}</mat-icon>
            {{ crumb.label }}
          </a>
          <span *ngIf="last" class="breadcrumb-active">
            <mat-icon *ngIf="crumb.icon" class="breadcrumb-icon">{{ crumb.icon }}</mat-icon>
            {{ crumb.label }}
          </span>
          <mat-icon *ngIf="!last" class="breadcrumb-separator">chevron_right</mat-icon>
        </li>
      </ol>
    </nav>
  `,
  styles: [`
    .breadcrumb-container {
      padding: 2px 0;
      background: transparent;
      margin-bottom: 8px;
    }

    .breadcrumb {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      list-style: none;
      margin: 0;
      padding: 0;
      gap: 2px;
    }

    .breadcrumb-item {
      display: flex;
      align-items: center;
      gap: 2px;
      font-size: 12px;
    }

    .breadcrumb-link {
      color: var(--sl-primary, #4f46e5);
      text-decoration: none;
      display: flex;
      align-items: center;
      gap: 2px;
      padding: 1px 4px;
      border-radius: 3px;
      transition: background 0.15s ease;
    }

    .breadcrumb-link:hover {
      background: rgba(79, 70, 229, 0.08);
      text-decoration: underline;
    }

    .breadcrumb-active {
      color: #616161;
      font-weight: 500;
      display: flex;
      align-items: center;
      gap: 2px;
      padding: 1px 4px;
    }

    .breadcrumb-icon {
      font-size: 13px;
      width: 13px;
      height: 13px;
      line-height: 13px;
    }

    .breadcrumb-separator {
      color: #bdbdbd;
      font-size: 14px;
      width: 14px;
      height: 14px;
    }

    @media (max-width: 600px) {
      .breadcrumb-item {
        font-size: 11px;
      }

      .breadcrumb-icon,
      .breadcrumb-separator {
        font-size: 12px;
        width: 12px;
        height: 12px;
      }
    }
  `]
})
export class BreadcrumbComponent implements OnInit {
  breadcrumbs: Breadcrumb[] = [];
  
  // Route labels mapping
  private routeLabels: { [key: string]: { label: string; icon?: string } } = {
    'admin': { label: 'Admin', icon: 'admin_panel_settings' },
    'dashboard': { label: 'Dashboard', icon: 'dashboard' },
    'seats': { label: 'Seats', icon: 'event_seat' },
    'students': { label: 'Students', icon: 'school' },
    'registration-requests': { label: 'Membership Requests', icon: 'how_to_reg' },
    'expenses': { label: 'Expenses', icon: 'payments' },
    'payments': { label: 'Payments', icon: 'account_balance_wallet' },
    'fees': { label: 'Fees', icon: 'account_balance_wallet' },
    'complaints': { label: 'Complaints', icon: 'feedback' },
    'bulk-whatsapp': { label: 'Bulk WhatsApp', icon: 'chat' },
    'notifications': { label: 'Notifications', icon: 'notifications' },
    'settings': { label: 'Settings', icon: 'settings' },
    'student': { label: 'Student', icon: 'school' },
    'home': { label: 'Home', icon: 'home' },
    'profile': { label: 'Profile', icon: 'person' },
    'explore': { label: 'Explore', icon: 'apps' },
    'calendar': { label: 'Calendar', icon: 'calendar_today' },
    'diary': { label: 'Diary', icon: 'auto_stories' },
    'utilities': { label: 'Utilities', icon: 'calculate' },
    'calculator': { label: 'Calculator', icon: 'calculate' },
    'library-grid': { label: 'Library Grid', icon: 'view_module' },
    'library-dashboard': { label: 'Library Dashboard', icon: 'dashboard' },
    'library-students': { label: 'Students', icon: 'school' },
    'library-registration-requests': { label: 'Membership Requests', icon: 'how_to_reg' },
    'library-expenses': { label: 'Expenses', icon: 'payments' },
    'library-complaints': { label: 'Complaints', icon: 'feedback' },
    'library-bulk-whatsapp': { label: 'Bulk WhatsApp', icon: 'chat' },
    'resources': { label: 'Resources', icon: 'book' },
    'library': { label: 'Library', icon: 'local_library' },
  };

  constructor(
    private router: Router,
    private activatedRoute: ActivatedRoute
  ) {}

  ngOnInit(): void {
    this.router.events
      .pipe(
        filter(event => event instanceof NavigationEnd),
        distinctUntilChanged()
      )
      .subscribe(() => {
        this.breadcrumbs = this.buildBreadcrumbs(this.activatedRoute.root);
      });
    
    // Initial breadcrumb build
    this.breadcrumbs = this.buildBreadcrumbs(this.activatedRoute.root);
  }

  private buildBreadcrumbs(
    route: ActivatedRoute,
    url: string = '',
    breadcrumbs: Breadcrumb[] = []
  ): Breadcrumb[] {
    // Get the child routes
    const children: ActivatedRoute[] = route.children;

    // Return if there are no more children
    if (children.length === 0) {
      return breadcrumbs;
    }

    // Iterate over each child
    for (const child of children) {
      // Get the route path
      const routeURL: string = child.snapshot.url
        .map(segment => segment.path)
        .join('/');

      // Skip empty paths
      if (routeURL !== '') {
        url += `/${routeURL}`;

        // Get label and icon for this route segment
        const routeConfig = this.routeLabels[routeURL] || { label: this.formatLabel(routeURL) };

        // Add breadcrumb
        breadcrumbs.push({
          label: routeConfig.label,
          url: url,
          icon: routeConfig.icon
        });
      }

      // Recursive call
      return this.buildBreadcrumbs(child, url, breadcrumbs);
    }

    return breadcrumbs;
  }

  private formatLabel(route: string): string {
    // Convert kebab-case to Title Case
    return route
      .split('-')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }
}
