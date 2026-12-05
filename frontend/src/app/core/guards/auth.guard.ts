import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { environment } from '../../../environments/environment';

export const authGuard: CanActivateFn = () => {
  // Mode démo : pas de vrai backend d'auth, on laisse toujours passer pour que le tableau de
  // bord soit accessible sans connexion (voir demo-mock.interceptor.ts et le bandeau démo).
  if (environment.demo) {
    return true;
  }

  const authService = inject(AuthService);
  if (authService.isAuthenticated()) {
    return true;
  }
  return inject(Router).parseUrl('/login');
};
