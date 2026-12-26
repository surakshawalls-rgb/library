import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot, provideRouter } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { workspaceGuard } from './auth.guard';

describe('Workspace access', () => {
  function guard(url: string, role: string | null, complete = true, adminOnly = false) {
    const user = role ? { role, profile: { name: complete ? 'Example' : '' } } : null;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            waitForInitialization: async () => {},
            currentUserValue: user,
            canEdit: () => role === 'editor' || role === 'su',
            isAdmin: () => role === 'su',
          },
        },
      ],
    });
    const route = {
      routeConfig: { path: url.split('/').pop() },
      data: { adminOnly },
    } as unknown as ActivatedRouteSnapshot;
    return TestBed.runInInjectionContext(() =>
      workspaceGuard(route, { url } as RouterStateSnapshot)
    );
  }
  it('retains the requested private link for sign in', async () => {
    expect(String(await guard('/student/profile', null))).toBe('/login?next=%2Fstudent%2Fprofile');
  });
  it('keeps a student out of staff pages', async () => {
    expect(String(await guard('/admin/seats', 'library_viewer'))).toBe('/student/home');
  });
  it('redirects incomplete profiles', async () => {
    expect(String(await guard('/student/calendar', 'viewer', false))).toBe('/student/onboarding');
  });
  it('protects bulk messaging from editors', async () => {
    expect(String(await guard('/admin/bulk-whatsapp', 'editor', true, true))).toBe(
      '/admin/dashboard'
    );
  });
  it('keeps a valid student deep link', async () => {
    expect(await guard('/student/diary', 'viewer')).toBeTrue();
  });
  it('allows staff to open student detail route', async () => {
    expect(await guard('/admin/students/abc-123', 'editor')).toBeTrue();
  });
  it('blocks students from bare /admin path', async () => {
    expect(String(await guard('/admin', 'viewer'))).toBe('/student/home');
  });
});
