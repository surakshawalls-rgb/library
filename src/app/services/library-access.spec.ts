import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';
import { SupabaseService } from './supabase.service';
import { libraryDestination } from './library-notification-routes';

describe('Library access', () => {
  const auth = {
    getSession: async () => ({ data: { session: null }, error: null }),
    onAuthStateChange: () => {},
    signInWithPassword: jasmine.createSpy(),
    signOut: jasmine.createSpy()
  };
  let service: AuthService;

  beforeEach(async () => {
    auth.signOut.calls.reset();
    TestBed.configureTestingModule({ providers: [
      { provide: SupabaseService, useValue: { supabase: { auth } } }
    ] });
    service = TestBed.inject(AuthService);
    await service.waitForInitialization();
  });

  afterEach(() => localStorage.removeItem('currentUser'));

  function login(modules?: string[]) {
    auth.signInWithPassword.and.resolveTo({
      data: { user: { id: 'test', user_metadata: { role: 'admin', modules } } },
      error: null
    });
    return service.login('test@example.org', 'test');
  }

  it('keeps only library access for a shared account', async () => {
    expect((await login(['other', 'library'])).success).toBeTrue();
    expect(service.currentUserValue?.modules).toEqual(['library']);
    expect(service.isAdmin()).toBeTrue();
  });

  it('rejects missing or unrelated modules even for an admin', async () => {
    for (const modules of [undefined, [], ['other']]) {
      expect((await login(modules)).success).toBeFalse();
      expect(service.isLoggedIn).toBeFalse();
      expect(service.canEdit()).toBeFalse();
      expect(service.isAdmin()).toBeFalse();
    }
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('handles legacy seat links and keeps outside destinations out of the inbox', () => {
    expect(libraryDestination('/library-seats')).toBe('/library-grid');
    expect(libraryDestination('/library-students')).toBe('/library-students');
    expect(libraryDestination('/other')).toBe('/library');
  });
});
