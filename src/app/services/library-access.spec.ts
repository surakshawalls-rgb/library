import { User } from '@supabase/supabase-js';
import { identity, landing, managementRoles } from './auth.service';
import { libraryDestination } from './library-notification-routes';

describe('Verified library roles', () => {
  function account(app_metadata = {}, user_metadata = {}) {
    return identity({
      id: 'synthetic',
      email: 'test@example.test',
      app_metadata,
      user_metadata,
    } as User);
  }
  for (const role of managementRoles)
    it('routes trusted ' + role + ' to the dashboard', () => {
      expect(landing(account({ library_role: role }))).toBe('/admin/dashboard');
    });
  it('never elevates an editable role, even if the modules include library', () => {
    expect(account({}, { role: 'su', modules: ['library'] })).toBeNull();
  });
  it('denies suspended staff', () => {
    expect(account({ library_role: 'su', library_suspended: true })).toBeNull();
  });
  it('onboards a public student and restores a completed profile', () => {
    expect(landing(account())).toBe('/student/onboarding');
    expect(landing(account({}, { library_profile: { name: 'Student' } }))).toBe('/student/home');
  });
  it('sends provisioned library viewers home', () => {
    expect(
      landing(account({}, { role: 'library_viewer', full_name: 'Student', modules: ['library'] }))
    ).toBe('/student/home');
  });
  it('uses the guarded administrative URLs for old notifications', () => {
    expect(libraryDestination('/library-seats')).toBe('/admin/seats');
    expect(libraryDestination('/library-grid')).toBe('/admin/seats');
    expect(libraryDestination('/library-dashboard')).toBe('/admin/dashboard');
    expect(libraryDestination('/library-complaints')).toBe('/admin/complaints');
    expect(libraryDestination('/library-bulk-whatsapp')).toBe('/admin/bulk-whatsapp');
    expect(libraryDestination('/other')).toBe('/library');
  });
});
