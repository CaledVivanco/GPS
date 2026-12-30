import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService } from './auth.service';

export const roleGuard: CanActivateFn = async (route): Promise<boolean | UrlTree> => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const state = await auth.waitUntilReady();
  const allowed = (route.data?.['roles'] as string[] | undefined) ?? [];
  if (state.user && allowed.includes(state.user.role)) return true;
  if (state.session && allowed.includes('tourist') && state.session.expiresAt > Date.now()) return true;
  if (state.user || state.session) return router.parseUrl(auth.homeForCurrentRole());
  return router.createUrlTree(['/acceder'], { queryParams: { returnUrl: route.url.map((part) => part.path).join('/') } });
};

export const guestOnlyGuard: CanActivateFn = async (): Promise<boolean | UrlTree> => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const state = await auth.waitUntilReady();
  if (!state.user && !state.session) return true;
  return router.parseUrl(auth.homeForCurrentRole());
};
