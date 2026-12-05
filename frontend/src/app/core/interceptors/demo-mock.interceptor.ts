import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { delay } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { API } from '../api-config';
import { getDemoStore } from '../demo/demo-store';
import { VerifyResponse } from '../models/document.model';

/**
 * Interceptor "démo" : actif uniquement quand environment.demo === true (voir app.config.ts,
 * qui ne l'enregistre que dans ce cas). Il court-circuite tous les appels HTTP connus de l'app
 * (documents-api, audit-service, blockchain-service, notification-service, siem-service,
 * ocr-service, auth) et répond avec les données du magasin en mémoire (demo-store.ts), qui
 * évolue toutes les quelques secondes pour simuler un flux d'évènements CDC/Kafka réel.
 *
 * Aucune requête ne part réellement sur le réseau pour ces routes : la démo fonctionne donc
 * sans backend (statique, servable depuis GitHub Pages).
 */

const LATENCY_MS = 300;

function ok<T>(body: T): Observable<HttpResponse<T>> {
  return of(new HttpResponse({ status: 200, body })).pipe(delay(LATENCY_MS));
}

function notFound(url: string): Observable<never> {
  return throwError(() => new HttpErrorResponse({ status: 404, statusText: 'Not Found', url })).pipe(
    delay(LATENCY_MS),
  ) as Observable<never>;
}

/** Retourne ce qui suit `base` dans `url` (sans le `/` séparateur), ou null si `url` ne commence pas par `base`. */
function afterBase(url: string, base: string): string | null {
  if (url === base) return '';
  if (url.startsWith(`${base}/`)) return url.slice(base.length + 1);
  return null;
}

export const demoMockInterceptor: HttpInterceptorFn = (req, next) => {
  if (!environment.demo) {
    return next(req);
  }

  const store = getDemoStore();
  const { url, method } = req;

  // --- Auth ---------------------------------------------------------------
  if (url === `${API.auth}/login` && method === 'POST') {
    return ok({ token: 'demo-token' });
  }

  // --- Documents ------------------------------------------------------------
  const docRem = afterBase(url, API.documents);
  if (docRem !== null) {
    if (docRem === '' && method === 'GET') {
      return ok(store.listDocuments());
    }
    if (docRem === '' && method === 'POST') {
      const form = req.body as FormData;
      const file = form?.get('file') as File | null;
      const uploadedBy = (form?.get('uploadedBy') as string) || 'demo';
      const created = store.uploadDocument(
        file?.name ?? 'document.pdf',
        file?.type ?? 'application/pdf',
        file?.size ?? 10_240,
        uploadedBy,
      );
      return ok(created);
    }
    const idMatch = docRem.match(/^(\d+)$/);
    if (idMatch && method === 'GET') {
      const doc = store.getDocument(Number(idMatch[1]));
      return doc ? ok(doc) : notFound(url);
    }
    const contentMatch = docRem.match(/^(\d+)\/content$/);
    if (contentMatch && method === 'GET') {
      const doc = store.getDocument(Number(contentMatch[1]));
      if (!doc) return notFound(url);
      const blob = new Blob([`Contenu simulé (mode démo) pour ${doc.filename}`], { type: doc.contentType });
      return of(new HttpResponse({ status: 200, body: blob })).pipe(delay(LATENCY_MS));
    }
  }

  // --- OCR --------------------------------------------------------------
  const ocrRem = afterBase(url, API.ocr);
  if (ocrRem !== null) {
    const idMatch = ocrRem.match(/^(\d+)$/);
    if (idMatch && method === 'GET') {
      const entry = store.getOcr(Number(idMatch[1]));
      return entry ? ok(entry) : notFound(url);
    }
  }

  // --- Intégrité / blockchain ---------------------------------------------
  const integrityRem = afterBase(url, API.integrity);
  if (integrityRem !== null) {
    if (integrityRem === '' && method === 'GET') {
      return ok(store.listIntegrity());
    }
    if (integrityRem === 'verify' && method === 'GET') {
      const list = store.listIntegrity();
      const response: VerifyResponse = { valid: true, linksChecked: list.length, brokenAtSeq: null };
      return ok(response);
    }
  }

  // --- Piste d'audit ---------------------------------------------------
  if (url === API.audit && method === 'GET') {
    return ok(store.listAudit());
  }

  // --- Notifications ------------------------------------------------------
  if (url === API.notifications && method === 'GET') {
    return ok(store.listNotifications());
  }

  // --- Alertes SIEM -------------------------------------------------------
  if (url === API.alerts && method === 'GET') {
    return ok(store.listAlerts());
  }

  // Requête non reconnue : on laisse passer (sans backend réel, elle échouera simplement).
  return next(req);
};
