import { HttpErrorResponse, HttpEvent, HttpHandlerFn, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, Observable, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';

const retried = new Set<string>();

export const authInterceptor: HttpInterceptorFn = (
  req: HttpRequest<unknown>,
  next: HttpHandlerFn,
): Observable<HttpEvent<unknown>> => {
  const auth = inject(AuthService);
  const key = req.method + ':' + req.url;

  // Never attach our token to Keycloak's own token endpoint (ROPC/refresh
  // grants authenticate via client_id + grant body, not a bearer token).
  const isTokenEndpoint = req.url.includes('/protocol/openid-connect/token');
  if (isTokenEndpoint) {
    return next(req);
  }

  const sendWithFreshToken = (): Observable<HttpEvent<unknown>> => {
    const token = auth.token;
    const authorized = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
    return next(authorized);
  };

  // Proactive expiry repair: if the persisted access token is within 30 s of
  // expiry (or already expired), refresh via the real grant_type=refresh_token
  // request BEFORE the call goes out — no 401 round-trip needed after F5.
  return from(auth.ensureFreshToken()).pipe(
    switchMap(() => sendWithFreshToken()),
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401 && !retried.has(key)) {
        retried.add(key);
        return from(auth.refreshToken()).pipe(
          switchMap((refreshed) => {
            const newToken = auth.token;
            if (refreshed && newToken) {
              return next(req.clone({ setHeaders: { Authorization: `Bearer ${newToken}` } }));
            }
            return throwError(() => error);
          }),
          catchError((e: unknown) => {
            retried.delete(key);
            return throwError(() => e);
          }),
        );
      }
      retried.delete(key);
      return throwError(() => error);
    }),
  );
};