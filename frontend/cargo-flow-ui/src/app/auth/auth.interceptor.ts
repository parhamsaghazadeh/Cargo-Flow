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

  const token = auth.token;
  const authorized = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(authorized).pipe(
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