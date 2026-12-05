import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';

import { routes } from './app.routes';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { demoMockInterceptor } from './core/interceptors/demo-mock.interceptor';
import { environment } from '../environments/environment';

// En mode démo (build "demo", voir angular.json), demoMockInterceptor court-circuite tous les
// appels HTTP connus avant qu'ils n'atteignent le réseau : aucun backend réel n'est nécessaire.
// En build normal (production/development), environment.demo est false et seul authInterceptor
// est utilisé, exactement comme avant.
const httpInterceptors = environment.demo ? [demoMockInterceptor, authInterceptor] : [authInterceptor];

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors(httpInterceptors)),
  ]
};
