import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { adminGuard, authGuard, libraryGuard, loginGuard } from './auth.guard';

describe('Staff route guards', () => {
  const navigate = jasmine.createSpy('navigate');
  function session(isLoggedIn: boolean, library: boolean, admin = false) {
    navigate.calls.reset();
    TestBed.configureTestingModule({ providers: [
      { provide: Router, useValue: { navigate } },
      { provide: AuthService, useValue: {
        waitForInitialization: async () => {}, isLoggedIn,
        hasAccess: (module: string) => library && module === 'library',
        isAdmin: () => admin
      }}
    ] });
  }

  it('denies anonymous access to staff pages', async () => {
    session(false, false);
    for (const guard of [authGuard, libraryGuard, adminGuard]) {
      expect(await TestBed.runInInjectionContext(guard)).toBeFalse();
    }
    expect(await TestBed.runInInjectionContext(loginGuard)).toBeTrue();
  });

  it('avoids redirecting a non-library account back to the guarded grid', async () => {
    session(true, false);
    expect(await TestBed.runInInjectionContext(libraryGuard)).toBeFalse();
    expect(await TestBed.runInInjectionContext(loginGuard)).toBeFalse();
    expect(navigate.calls.mostRecent().args[0]).toEqual(['/library']);
  });

  it('allows library access without admin access', async () => {
    session(true, true);
    expect(await TestBed.runInInjectionContext(libraryGuard)).toBeTrue();
    expect(await TestBed.runInInjectionContext(adminGuard)).toBeFalse();
  });

  it('denies administrators without library access', async () => {
    session(true, false, true);
    expect(await TestBed.runInInjectionContext(adminGuard)).toBeFalse();
    expect(navigate).toHaveBeenCalledWith(['/library']);
  });

  it('allows administrators through the admin guard', async () => {
    session(true, true, true);
    expect(await TestBed.runInInjectionContext(adminGuard)).toBeTrue();
  });
});
