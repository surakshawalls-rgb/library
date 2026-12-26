import { Routes } from '@angular/router';
import { loginGuard, workspaceGuard } from './guards/auth.guard';

const inbox = () => import('./workspace/pages').then((m) => m.InboxComponent);
const profile = () => import('./workspace/pages').then((m) => m.StudentProfileComponent);
const tools = () => import('./student/study.component').then((m) => m.StudyComponent);
const resources = () =>
  import('./pages/digital-library/digital-library.component').then(
    (m) => m.DigitalLibraryComponent
  );

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'library' },
  {
    path: 'login',
    canActivate: [loginGuard],
    loadComponent: () => import('./pages/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'library',
    pathMatch: 'full',
    loadComponent: () =>
      import('./pages/library-public/library-public.component').then(
        (m) => m.LibraryPublicComponent
      ),
  },
      {
        path: 'library/calendar',
        loadComponent: () =>
          import('./workspace/public-shell.component').then((m) => m.PublicShellComponent),
        children: [
          { path: '', data: { tool: 'calendar', public: true }, loadComponent: tools },
        ],
      },
      {
        path: 'library/diary',
        loadComponent: () =>
          import('./workspace/public-shell.component').then((m) => m.PublicShellComponent),
        children: [
          { path: '', data: { tool: 'diary', public: true }, loadComponent: tools },
        ],
      },
      {
        path: 'library/calculator',
        loadComponent: () =>
          import('./workspace/public-shell.component').then((m) => m.PublicShellComponent),
        children: [
          { path: '', data: { tool: 'calculator', public: true }, loadComponent: tools },
        ],
      },
      {
        path: 'library/resources',
        loadComponent: () =>
          import('./workspace/public-shell.component').then((m) => m.PublicShellComponent),
        children: [{ path: '', loadComponent: resources }],
      },
      {
        path: 'library/clock',
        loadComponent: () =>
          import('./workspace/public-shell.component').then((m) => m.PublicShellComponent),
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./workspace/smart-clock.component').then((m) => m.SmartClockComponent),
          },
        ],
      },
      {
        path: 'library/games',
        loadComponent: () =>
          import('./workspace/public-shell.component').then((m) => m.PublicShellComponent),
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./workspace/mind-refresh.component').then((m) => m.MindRefreshComponent),
          },
        ],
      },
      {
        path: 'library/utilities',
        loadComponent: () =>
          import('./workspace/public-shell.component').then((m) => m.PublicShellComponent),
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./workspace/utility-hub.component').then((m) => m.UtilityHubComponent),
          },
        ],
      },
      {
        path: 'library/pdf-editor',
        loadComponent: () =>
          import('./workspace/public-shell.component').then((m) => m.PublicShellComponent),
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./workspace/pdf-editor.component').then((m) => m.PdfEditorComponent),
          },
        ],
      },
      {
        path: 'library/image-editor',
        loadComponent: () =>
          import('./workspace/public-shell.component').then((m) => m.PublicShellComponent),
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./workspace/image-editor.component').then((m) => m.ImageEditorComponent),
          },
        ],
      },
      {
        path: 'library/age',
        loadComponent: () =>
          import('./workspace/public-shell.component').then((m) => m.PublicShellComponent),
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./workspace/age-calculator.component').then((m) => m.AgeCalculatorComponent),
          },
        ],
      },
      {
        path: 'library/date-diff',
        loadComponent: () =>
          import('./workspace/public-shell.component').then((m) => m.PublicShellComponent),
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./workspace/date-diff.component').then((m) => m.DateDiffComponent),
          },
        ],
      },
      {
        path: 'library/dictionary',
        loadComponent: () =>
          import('./workspace/public-shell.component').then((m) => m.PublicShellComponent),
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./workspace/dictionary.component').then((m) => m.DictionaryComponent),
          },
        ],
      },
      {
        path: 'library/resume',
        loadComponent: () =>
          import('./workspace/public-shell.component').then((m) => m.PublicShellComponent),
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./workspace/resume-builder.component').then((m) => m.ResumeBuilderComponent),
          },
        ],
      },
  { path: 'resources', loadComponent: resources },
  {
    path: 'student',
    canActivateChild: [workspaceGuard],
    loadComponent: () => import('./workspace/shell').then((m) => m.StudentShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'home' },
      {
        path: 'home',
        loadComponent: () => import('./workspace/pages').then((m) => m.StudentHomeComponent),
      },
      { path: 'onboarding', loadComponent: profile },
      { path: 'profile', loadComponent: profile },
      { path: 'settings', redirectTo: 'profile' },
      { path: 'notifications', loadComponent: inbox },
      { path: 'resources', loadComponent: resources },
      {
        path: 'seats',
        loadComponent: () =>
          import('./workspace/student-seats.component').then((m) => m.StudentSeatsComponent),
      },
      {
        path: 'fees',
        loadComponent: () =>
          import('./workspace/student-fees.component').then((m) => m.StudentFeesComponent),
      },
      { path: 'receipts', redirectTo: 'fees' },
      {
        path: 'explore',
        loadComponent: () => import('./workspace/pages').then((m) => m.ExploreComponent),
      },
      { path: 'calendar', redirectTo: 'home' },
      {
        path: 'attendance',
        loadComponent: () =>
          import('./workspace/student-attendance.component').then(
            (m) => m.StudentAttendanceComponent
          ),
      },
      {
        path: 'complaints',
        loadComponent: () =>
          import('./workspace/student-complaints.component').then(
            (m) => m.StudentComplaintsComponent
          ),
      },
      { path: 'diary', data: { tool: 'diary' }, loadComponent: tools },
      { path: 'utilities/calculator', data: { tool: 'calculator' }, loadComponent: tools },
      {
        path: 'clock',
        loadComponent: () =>
          import('./workspace/smart-clock.component').then((m) => m.SmartClockComponent),
      },
      {
        path: 'utilities/stopwatch',
        redirectTo: 'clock',
      },
      {
        path: 'games',
        loadComponent: () =>
          import('./workspace/mind-refresh.component').then((m) => m.MindRefreshComponent),
      },
      {
        path: 'utilities',
        loadComponent: () =>
          import('./workspace/utility-hub.component').then((m) => m.UtilityHubComponent),
      },
      {
        path: 'pdf-editor',
        loadComponent: () =>
          import('./workspace/pdf-editor.component').then((m) => m.PdfEditorComponent),
      },
      {
        path: 'image-editor',
        loadComponent: () =>
          import('./workspace/image-editor.component').then((m) => m.ImageEditorComponent),
      },
      {
        path: 'age',
        loadComponent: () =>
          import('./workspace/age-calculator.component').then((m) => m.AgeCalculatorComponent),
      },
      {
        path: 'date-diff',
        loadComponent: () =>
          import('./workspace/date-diff.component').then((m) => m.DateDiffComponent),
      },
      {
        path: 'dictionary',
        loadComponent: () =>
          import('./workspace/dictionary.component').then((m) => m.DictionaryComponent),
      },
      {
        path: 'resume',
        loadComponent: () =>
          import('./workspace/resume-builder.component').then((m) => m.ResumeBuilderComponent),
      },
    ],
  },
  {
    path: 'admin',
    canActivateChild: [workspaceGuard],
    loadComponent: () => import('./workspace/shell').then((m) => m.AdminShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./pages/library-dashboard/library-dashboard.component').then(
            (m) => m.LibraryDashboardComponent
          ),
      },
      {
        path: 'seats',
        loadComponent: () =>
          import('./pages/library-grid/library-grid.component').then((m) => m.LibraryGridComponent),
      },
      {
        path: 'students',
        loadComponent: () =>
          import('./pages/library-students/library-students.component').then(
            (m) => m.LibraryStudentsComponent
          ),
      },
      {
        path: 'students/:studentId',
        loadComponent: () =>
          import('./pages/library-students/library-students.component').then(
            (m) => m.LibraryStudentsComponent
          ),
      },
      {
        path: 'students/:studentId/payments',
        loadComponent: () =>
          import('./pages/admin-payments/admin-payments.component').then(
            (m) => m.AdminPaymentsComponent
          ),
      },
      {
        path: 'payments',
        loadComponent: () =>
          import('./pages/admin-payments/admin-payments.component').then(
            (m) => m.AdminPaymentsComponent
          ),
      },
      {
        path: 'expenses',
        loadComponent: () =>
          import('./pages/library-expenses/library-expenses.component').then(
            (m) => m.LibraryExpensesComponent
          ),
      },
      {
        path: 'registration-requests',
        loadComponent: () =>
          import(
            './pages/library-registration-requests/library-registration-requests.component'
          ).then((m) => m.LibraryRegistrationRequestsComponent),
      },
      {
        path: 'complaints',
        data: { adminOnly: true },
        loadComponent: () =>
          import('./pages/library-complaints/library-complaints.component').then(
            (m) => m.LibraryComplaintsComponent
          ),
      },
      {
        path: 'bulk-whatsapp',
        pathMatch: 'full',
        redirectTo: 'notifications',
      },
      { path: 'notifications', loadComponent: inbox },
      { path: 'settings', loadComponent: profile },
      { path: 'resources', loadComponent: resources },
    ],
  },
  { path: 'library-dashboard', pathMatch: 'full', redirectTo: 'admin/dashboard' },
  { path: 'library-grid', pathMatch: 'full', redirectTo: 'admin/seats' },
  { path: 'library-students', pathMatch: 'full', redirectTo: 'admin/students' },
  { path: 'library-expenses', pathMatch: 'full', redirectTo: 'admin/expenses' },
  {
    path: 'library-registration-requests',
    pathMatch: 'full',
    redirectTo: 'admin/registration-requests',
  },
  { path: 'library-complaints', pathMatch: 'full', redirectTo: 'admin/complaints' },
  { path: 'library-bulk-whatsapp', pathMatch: 'full', redirectTo: 'admin/notifications' },
  { path: 'payments', pathMatch: 'full', redirectTo: 'admin/payments' },
  { path: 'payments/history', pathMatch: 'full', redirectTo: 'admin/payments' },
  { path: 'payments/pending', pathMatch: 'full', redirectTo: 'admin/payments' },
  { path: 'study/calendar', redirectTo: 'student/home' },
  { path: 'study/diary', redirectTo: 'student/diary' },
  { path: 'study/calculator', redirectTo: 'student/utilities/calculator' },
  { path: 'study', redirectTo: 'student/home' },
  { path: '**', redirectTo: 'library' },
];
