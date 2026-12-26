import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService, landing } from '../services/auth.service';

export const loginGuard: CanActivateFn = async () => {
  const auth = inject(AuthService),
    router = inject(Router);
  if (!auth.locked) await auth.waitForInitialization();
  return auth.isLoggedIn ? router.parseUrl(landing(auth.currentUserValue)) : true;
};

export const workspaceGuard: CanActivateFn = async (route, state) => {
  const auth = inject(AuthService),
    router = inject(Router);
  await auth.waitForInitialization();
  const user = auth.currentUserValue;
  if (!user) return router.createUrlTree(['/login'], { queryParams: { next: state.url } });
  const home = landing(user);
  const admin = state.url === '/admin' || state.url.startsWith('/admin/') || state.url.startsWith('/admin?');
  if (admin !== auth.canEdit() || (route.data['adminOnly'] && !auth.isAdmin()))
    return router.parseUrl(home);
  if (!admin && (route.routeConfig?.path === 'onboarding') !== !user.profile.name)
    return router.parseUrl(home);
  return true;
};
