import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject } from 'rxjs';
import { User as Identity } from '@supabase/supabase-js';
import { SqliteService } from '../core/storage/sqlite.service';
import { SupabaseService } from './supabase.service';

export const managementRoles = ['su', 'admin', 'library_manager', 'editor'] as const;
export type Staff = (typeof managementRoles)[number];
export interface Profile {
  name: string;
  mobile: string;
  gmail: string;
  goal: string;
  language: string;
  photo: string;
  theme: 'light' | 'dark' | 'system';
  notifications: boolean;
}
export interface User {
  id: string;
  email: string;
  role: Staff | 'library_viewer' | 'viewer';
  full_name: string;
  profile: Profile;
  modules: ['library'];
  is_suspended: boolean;
  can_delete: boolean;
}
export function identity(user: Identity): User | null {
  const claims = user.app_metadata || {};
  const meta = user.user_metadata || {};
  if (claims['library_suspended'] || meta['is_suspended']) return null;
  const role = claims['library_role'];
  const staff = managementRoles.includes(role);
  // Editable metadata can personalize a student view, never grant staff access.
  if (
    !staff &&
    (managementRoles.includes(meta['role']) ||
      meta['role'] === 'labour_staff' ||
      (Array.isArray(meta['modules']) && !meta['modules'].includes('library')))
  )
    return null;
  const p = meta['library_profile'] || {};
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const name = text(p.name) || text(meta['full_name']);
  const profile: Profile = {
    name,
    mobile: text(p.mobile) || text(meta['mobile']),
    gmail: text(p.gmail) || (user.email?.toLowerCase().endsWith('@gmail.com') ? user.email : ''),
    goal: text(p.goal),
    language: text(p.language) || 'English',
    photo: /^data:image\/(jpeg|png|webp);base64,/.test(text(p.photo)) ? p.photo : '',
    theme: ['dark', 'light'].includes(p.theme) ? p.theme : 'system',
    notifications: p.notifications !== false,
  };
  return {
    id: user.id,
    email: user.email || '',
    role: staff ? role : meta['role'] === 'library_viewer' ? 'library_viewer' : 'viewer',
    full_name: name || user.email || 'Student',
    profile,
    modules: ['library'],
    is_suspended: false,
    can_delete: role === 'su',
  };
}
export type CompletionTier = 'red' | 'yellow' | 'green' | 'king';
export interface ProfileCompletion {
  percent: number;
  tier: CompletionTier;
  label: string;
  missing: string[];
}
export function profileCompletion(p: Profile): ProfileCompletion {
  const checks: [boolean, string][] = [
    [!!p.name?.trim(), 'Full name'],
    [!!p.mobile?.trim(), 'Mobile number'],
    [!!p.goal?.trim(), 'Exam / career goal'],
    [!!p.language?.trim(), 'Language'],
    [!!p.photo?.trim(), 'Profile photo'],
  ];
  const done = checks.filter(([ok]) => ok).length;
  const percent = Math.round((done / checks.length) * 100);
  const missing = checks.filter(([ok]) => !ok).map(([, label]) => label);
  const tier: CompletionTier =
    percent === 100 ? 'king' : percent >= 70 ? 'green' : percent >= 40 ? 'yellow' : 'red';
  const label =
    tier === 'king'
      ? 'Complete'
      : tier === 'green'
        ? 'Almost done'
        : tier === 'yellow'
          ? 'Partial'
          : 'Incomplete';
  return { percent, tier, label, missing };
}

export function landing(user: User | null) {
  if (!user) return '/login';
  if (managementRoles.some((r) => r === user.role)) return '/admin/dashboard';
  return user.profile.name ? '/student/home' : '/student/onboarding';
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private client = inject(SupabaseService);
  private sqlite = inject(SqliteService);
  private db = this.client.supabase;
  private router = inject(Router);
  private dialogs = inject(MatDialog);
  private state = new BehaviorSubject<User | null>(null);
  readonly currentUser$ = this.state.asObservable();
  get currentUserValue() {
    return this.state.value;
  }
  get isLoggedIn() {
    return !!this.state.value;
  }
  private generation = 0;
  private signingIn = false;
  locked = localStorage.getItem('sl:locked') === '1';
  private initialization: Promise<void>;
  notice = '';
  constructor() {
    this.cleanLegacy();
    this.initialization = this.restore();
    this.db.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        if (this.isLoggedIn) void this.lock();
        return;
      }
      if (this.locked || this.signingIn || !session || event === 'INITIAL_SESSION') return;
      if (this.currentUserValue && this.currentUserValue.id !== session.user.id) {
        void this.lock();
        return;
      }
      if (
        this.isLoggedIn &&
        (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED' || event === 'SIGNED_IN')
      ) {
        setTimeout(() => {
          if (this.isLoggedIn && !this.locked) void this.restore();
        });
      }
    });
    window.addEventListener('storage', (e) => {
      if (e.key === 'sl:locked' && e.newValue === '1' && this.isLoggedIn) void this.lock();
    });
  }
  private cleanLegacy() {
    localStorage.removeItem('currentUser');
    localStorage.removeItem('supabaseSession');
    sessionStorage.removeItem('library_seats_cache');
  }
  private async restore() {
    const epoch = this.generation;
    if (this.locked) {
      await this.client.clearSession();
      return;
    }
    try {
      const session = await this.db.auth.getSession();
      if (!session.data.session) {
        if (this.isLoggedIn) await this.lock();
        return;
      }
      // Server-verified identity, never trust a cached session object for staff grants.
      const { data, error } = await this.db.auth.getUser();
      if (epoch !== this.generation || this.locked) return;
      const user = !error && data.user && identity(data.user);
      if (
        !user ||
        (this.currentUserValue &&
          (this.currentUserValue.role !== user.role ||
            this.currentUserValue.id !== user.id ||
            !!this.currentUserValue.profile.name !== !!user.profile.name))
      ) {
        this.notice = 'Library access could not be verified. Please sign in again.';
        await this.logout();
      } else this.state.next(user);
    } catch {
      if (epoch === this.generation && this.isLoggedIn) await this.lock();
    }
  }
  waitForInitialization() {
    return this.initialization;
  }
  async login(email: string, password: string) {
    await this.initialization;
    const epoch = ++this.generation;
    this.signingIn = true;
    this.notice = '';
    try {
      const { data, error } = await this.db.auth.signInWithPassword({ email, password });
      if (error || !data.user || !data.session)
        return { success: false, error: 'Check your email and password or try again later.' };
      const user = identity(data.user);
      if (!user || epoch !== this.generation) {
        await this.logout();
        return {
          success: false,
          error:
            'Library access is suspended or requires a verified library assignment. Contact the library desk.',
        };
      }
      this.locked = false;
      localStorage.removeItem('sl:locked');
      this.state.next(user);
      return { success: true };
    } finally {
      this.signingIn = false;
    }
  }
  async updateProfile(profile: Profile) {
    const id = this.currentUserValue?.id;
    if (!id || !profile.name.trim()) throw Error('Enter your full name.');
    const { data, error } = await this.db.auth.updateUser({ data: { library_profile: profile } });
    const next = data.user && identity(data.user);
    if (error || !next || next.id !== id || this.currentUserValue?.id !== id)
      throw Error('Could not save this profile. Please retry.');
    this.state.next(next);
  }
  private async lock() {
    ++this.generation;
    this.locked = true;
    localStorage.setItem('sl:locked', '1');
    this.state.next(null);
    this.dialogs.closeAll();
    this.cleanLegacy();
    void this.db.removeAllChannels();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
  async logout() {
    const id = this.currentUserValue?.id;
    const token = sessionStorage.getItem('sl:push');
    sessionStorage.removeItem('sl:push');
    const redirect = this.lock();
    const timeout = (ms: number) =>
      new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));
    const finish = async () => {
      try {
        if (id && token && navigator.onLine) {
          await Promise.race([
            this.db
              .from('user_push_tokens')
              .update({ is_active: false })
              .eq('user_id', id)
              .eq('fcm_token', token),
            timeout(1200),
          ]);
        }
        const result = await Promise.race([
          this.db.auth.signOut({ scope: 'local' }),
          timeout(2500),
        ]);
        if (!result || result.error)
          this.notice = 'Signed out locally. Remote session revocation was not confirmed.';
      } catch {
        this.notice = 'Signed out locally. Remote session revocation was not confirmed.';
      } finally {
        if (id) {
          await Promise.race([this.sqlite.clearUserData(id), timeout(1200)]);
        }
        await this.client.clearSession();
      }
    };
    this.initialization = finish();
    await Promise.all([redirect, this.initialization]);
  }
  hasAccess(module: 'library') {
    return module === 'library' && this.isLoggedIn;
  }
  canEdit() {
    return managementRoles.some((r) => r === this.currentUserValue?.role);
  }
  canView() {
    return this.isLoggedIn;
  }
  canDelete() {
    return this.currentUserValue?.role === 'su';
  }
  isAdmin() {
    return this.canDelete() || this.currentUserValue?.role === 'admin';
  }
  isEditor() {
    return this.currentUserValue?.role === 'editor';
  }
  isLibraryManager() {
    return this.currentUserValue?.role === 'library_manager';
  }
  isLibraryViewer() {
    return this.currentUserValue?.role === 'library_viewer';
  }
  isViewer() {
    return this.currentUserValue?.role === 'viewer';
  }
}
