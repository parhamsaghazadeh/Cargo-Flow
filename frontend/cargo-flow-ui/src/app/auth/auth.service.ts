import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import Keycloak from 'keycloak-js';
import { environment } from '../../environments/environment';

const KEYCLOAK_CONFIG = environment.keycloak;

const API_BASE = `${environment.userApi}/auth`;

export interface SignupPayload {
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  phone: string;
  age: number;
  role?: 'DRIVER' | 'CUSTOMER';
}

const SELECTED_ROLE_KEY = 'cargo-flow:selected-role';
/**
 * Session persistence for the ROPC token pair. keycloak-js never sees these
 * tokens (login goes through our own form + password grant), so without this
 * the access/refresh tokens live only in memory and a page refresh loses the
 * session even though keycloak-js's auth cookie still says "authenticated".
 */
const TOKEN_STORAGE_KEY = 'cargo-flow:tokens';

interface PersistedTokens {
  accessToken: string;
  refreshToken?: string;
  /** epoch millis at which the access token expires (iat + expires_in). */
  expiresAt: number;
}

/** Decode a JWT payload without verifying the signature (claims only). */
function decodeJwtPayload(token: string): Record<string, unknown> {
  const payload = token.split('.')[1] ?? '';
  const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  const json = decodeURIComponent(
    atob(padded)
      .split('')
      .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
      .join(''),
  );
  return JSON.parse(json) as Record<string, unknown>;
}

export interface CustomerResponse {
  id: number;
  name: string;
  lastName: string;
  age: number | null;
  email: string;
  phone: string;
  dateOfBirth?: string | null;
  address?: string | null;
  createdAt: string;
}

export interface LoginCheckResponse {
  exists: boolean;
  message: string;
}

export interface UserProfile {
  id?: number;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  username: string;
  /** Age captured at signup; synced from the user profile (/me) so it is never dropped. */
  age?: number | null;
  dateOfBirth?: string | null;
  address?: string | null;
  roles: string[];
}

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
}

interface MeApiResponse {
  id: number;
  name: string;
  lastName: string;
  age: number | null;
  email: string;
  phone: string;
  dateOfBirth?: string | null;
  address?: string | null;
  username: string;
  keycloakId: string;
  roles: string[];
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly keycloak = new Keycloak(KEYCLOAK_CONFIG);
  private readonly http = inject(HttpClient);
  private ready = false;
  private readonly authState = signal(false);
  private readonly loginSuccessSignal = signal(false);
  private tokenClaims: Record<string, unknown> | null = null;
  private accessToken: string | null = null;

  constructor() {}

  async init(): Promise<boolean> {
    if (this.ready) {
      return this.authState();
    }
    try {
      // No `onLoad` on purpose: this app authenticates through its own login form
      // (Resource Owner Password Grant against the Keycloak token endpoint).
      // `onLoad: 'check-sso'` bounces every anonymous visitor to the hosted Keycloak
      // login page, which Keycloak then rejects with "Invalid parameter: redirect_uri"
      // unless every app URL is allow-listed on the client. An incoming callback
      // (silent check-sso / login redirect) is still detected and processed.
      const authenticated = await this.keycloak.init({
        // Disable the 3rd-party-cookie login iframe check: in local/dev the
        // silent-check iframe never posts back a message and keycloak-js then
        // throws "Timeout when waiting for 3rd party check iframe message".
        // This app authenticates via its own form (ROPC), so the iframe check
        // is unnecessary.
        checkLoginIframe: false,
        silentCheckSsoRedirectUri: window.location.origin + '/assets/silent-check-sso.html',
        silentCheckSsoFallback: false,
      });
      // Session-restore: the ROPC tokens are NOT held by keycloak-js (we never
      // called keycloak.login()), so on a page reload the auth cookie can say
      // "authenticated" while token/tokenParsed are undefined. Restore the
      // persisted token pair here so auth.token, guards and API calls work
      // immediately after F5. A stale/expired pair is repaired by the real
      // refresh_token grant in refreshToken() (called lazily / on 401).
      this.restorePersistedTokens();
      // F5 failure-mode fix: only treat the app as logged in when there is a
      // usable persisted session. keycloak-js's auth cookie can survive as
      // `authenticated=true` even after the ROPC tokens are gone (it is set by
      // init() regardless of our password-grant login), which used to make
      // guards pass while every API call went out unauthenticated → 401 →
      // login redirect.
      this.authState.set(this.hasValidPersistedSession());
      this.ready = true;
      return this.authState();
    } catch (error) {
      console.error('Keycloak initialization failed', error);
      this.authState.set(false);
      this.ready = true;
      return false;
    }
  }

  get isAuthenticated(): boolean {
    return this.authState();
  }

  isLoggedIn(): boolean {
    return this.authState();
  }

  get username(): string | undefined {
    return this.claims()?.['preferred_username'] as string | undefined;
  }

  get firstName(): string | undefined {
    return this.claims()?.['given_name'] as string | undefined;
  }

  get lastName(): string | undefined {
    return this.claims()?.['family_name'] as string | undefined;
  }

  get email(): string | undefined {
    return this.claims()?.['email'] as string | undefined;
  }

  get phone(): string | undefined {
    return this.claimAttribute('phone_number') ?? '';
  }

  getProfile(): UserProfile | null {
    const claims = this.claims();
    if (!claims) {
      return null;
    }
    return {
      // driver_id = 0 defect fix: expose the claim-derived user id so callers
      // (driver marketplace accept) can send a real driverId instead of the
      // `?? 0` sentinel. getMe() already returns id; this mirrors it from the
      // decoded token claims.
      id: this.customerIdFromClaims(),
      firstName: (claims['given_name'] as string) ?? '',
      lastName: (claims['family_name'] as string) ?? '',
      phone: this.claimAttribute('phone_number') ?? '',
      email: (claims['email'] as string) ?? '',
      username: (claims['preferred_username'] as string) ?? '',
      dateOfBirth: this.claimAttribute('date_of_birth') ?? null,
      address: this.claimAttribute('address') ?? null,
      roles: this.getRoles(),
    };
  }

  get token(): string | undefined {
    return this.accessToken ?? this.keycloak.token;
  }

  get avatarPicture(): string | undefined {
    return this.claims()?.['picture'] as string | undefined;
  }

  getRoles(): string[] {
    const claims = this.claims() as
      | {
          roles?: string[];
          realm_access?: { roles?: string[] };
          resource_access?: Record<string, { roles?: string[] }>;
          user?: { attributes?: Record<string, string[] | string> };
          attributes?: Record<string, string[] | string>;
        }
      | undefined;
    if (!claims) {
      return [];
    }
    const roleSets: string[][] = [];
    if (Array.isArray(claims.roles)) {
      roleSets.push(claims.roles);
    }
    if (claims.realm_access?.roles) {
      roleSets.push(claims.realm_access.roles);
    }
    if (claims.resource_access) {
      for (const client of Object.values(claims.resource_access)) {
        if (client?.roles) {
          roleSets.push(client.roles);
        }
      }
    }
    const userAttributes =
      claims.user?.attributes ??
      claims.attributes ??
      (claims.user as Record<string, unknown> | undefined)?.['roles'];
    if (Array.isArray(userAttributes)) {
      roleSets.push(userAttributes as string[]);
    } else if (userAttributes && typeof userAttributes === 'object') {
      for (const value of Object.values(userAttributes)) {
        if (Array.isArray(value)) {
          roleSets.push(value as string[]);
        } else if (typeof value === 'string') {
          roleSets.push([value]);
        }
      }
    }
    return [...new Set(roleSets.flat())];
  }

  hasRole(role: string): boolean {
    const normalized = role.trim().toUpperCase();
    return this.getRoles()
      .map((r) => r.trim().toUpperCase())
      .includes(normalized);
  }

  getHomeRoute(): string {
    if (this.hasRole('CUSTOMER')) {
      return '/customer-dashboard';
    }
    if (this.hasRole('DRIVER')) {
      return '/driver-dashboard';
    }
    return '/dashboard';
  }

  private claims(): Record<string, unknown> | undefined {
    return this.tokenClaims ?? (this.keycloak.tokenParsed as Record<string, unknown> | undefined);
  }

  private claimAttribute(name: string): string | undefined {
    const claims = this.claims();
    if (!claims) {
      return undefined;
    }
    const topLevel = claims[name];
    if (typeof topLevel === 'string' && topLevel.length > 0) {
      return topLevel;
    }
    const attributes =
      (claims['attributes'] as Record<string, string[] | string> | undefined) ??
      (claims['user'] as { attributes?: Record<string, string[] | string> } | undefined)?.attributes;
    const value = attributes?.[name];
    if (Array.isArray(value)) {
      return value[0];
    }
    if (typeof value === 'string') {
      return value;
    }
    return undefined;
  }

  private decodeJwt(token: string): Record<string, unknown> {
    const payload = token.split('.')[1] ?? '';
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = decodeURIComponent(
      atob(padded)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join(''),
    );
    return JSON.parse(json) as Record<string, unknown>;
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.ready) {
      await this.init();
    }
    if (!this.keycloak) {
      throw new Error('Keycloak client is not available');
    }
  }

  async loginWithPassword(identifier: string, password: string): Promise<void> {
    const body = new HttpParams()
      .set('grant_type', 'password')
      .set('client_id', KEYCLOAK_CONFIG.clientId)
      .set('username', identifier)
      .set('password', password);
    const headers = new HttpHeaders({ 'Content-Type': 'application/x-www-form-urlencoded' });
    const tokenUrl = `${KEYCLOAK_CONFIG.url}/realms/${KEYCLOAK_CONFIG.realm}/protocol/openid-connect/token`;
    const response = await firstValueFrom(
      this.http.post<TokenResponse>(tokenUrl, body.toString(), { headers }),
    );
    this.accessToken = response.access_token;
    this.tokenClaims = this.decodeJwt(response.access_token);
    // Persist the full token pair for the session: the refresh_token was
    // previously discarded, which made every page reload / token expiry an
    // unavoidable logout.
    this.persistTokens({
      accessToken: response.access_token,
      refreshToken: response.refresh_token,
      expiresAt: Date.now() + (response.expires_in ?? 300) * 1000,
    });
    this.authState.set(true);
    this.ready = true;
  }

  async login(): Promise<void> {
    throw new Error('External Keycloak login is disabled. Use loginWithPassword() instead.');
  }

  signup(payload: SignupPayload): Promise<CustomerResponse> {
    return firstValueFrom(this.http.post<CustomerResponse>(`${API_BASE}/signup`, payload));
  }

  checkUserExists(identifier: string): Promise<LoginCheckResponse> {
    return firstValueFrom(this.http.post<LoginCheckResponse>(`${API_BASE}/check`, { identifier }));
  }

  async getMe(): Promise<UserProfile | null> {
    await this.ensureInitialized();
    const headers = this.authHeaders();
    const me = await firstValueFrom(
      this.http.get<MeApiResponse>(`${API_BASE}/me`, { headers }),
    );
    return {
      id: me.id,
      firstName: me.name ?? '',
      lastName: me.lastName ?? '',
      phone: me.phone ?? '',
      email: me.email ?? '',
      username: me.username ?? '',
      // Requirement: age is persisted/synced from the user profile — map it here
      // instead of dropping it, so the signup value survives later profile loads.
      age: me.age ?? null,
      dateOfBirth: me.dateOfBirth ?? null,
      address: me.address ?? null,
      roles: me.roles ?? [],
    };
  }

  async updateProfile(profile: Partial<UserProfile>): Promise<CustomerResponse> {
    await this.ensureInitialized();
    await this.refreshToken();
    const headers = this.authHeaders();
    const id = profile.id ?? this.customerIdFromClaims();
    if (!id) {
      throw new Error('Customer ID not available');
    }
    const body = {
      name: profile.firstName ?? '',
      lastName: profile.lastName ?? '',
      age: profile.dateOfBirth ? this.ageFromDate(profile.dateOfBirth) : null,
      email: profile.email ?? '',
      phone: profile.phone ?? '',
      dateOfBirth: profile.dateOfBirth ?? null,
      address: profile.address ?? '',
    };
    return firstValueFrom(
      this.http.put<CustomerResponse>(`${environment.userApi}/customers/${id}`, body, { headers }),
    );
  }

  async deleteAccount(password: string): Promise<void> {
    await this.ensureInitialized();
    const headers = this.authHeaders();
    await firstValueFrom(
      this.http.post<void>(`${environment.userApi}/users/account/delete`, { password }, { headers }),
    );
  }

  clearAuth(): void {
    this.clearPersistedTokens();
    this.accessToken = null;
    this.tokenClaims = null;
    this.authState.set(false);
    this.ready = false;
    this.loginSuccessSignal.set(false);
    this.clearSelectedRole();
  }

  private authHeaders(): HttpHeaders {
    const token = this.accessToken ?? this.keycloak.token;
    return new HttpHeaders(token ? { Authorization: `Bearer ${token}` } : {});
  }

  async refreshToken(): Promise<boolean> {
    // 1) If keycloak-js itself owns a live session (hosted-login/callback
    //    flow), use its built-in refresh. ROPC sessions must NOT take this
    //    path: mirroring tokens into keycloak-js made updateToken() operate
    //    on state it does not own and fail after F5 — the ROPC branch below
    //    is the correct recovery for our own login form.
    if (this.keycloak.authenticated && this.keycloak.token && this.keycloak.refreshToken
        && !this.readPersistedTokens()) {
      try {
        const refreshed = await this.keycloak.updateToken(30);
        if (refreshed) {
          this.accessToken = this.keycloak.token ?? null;
          this.tokenClaims = this.keycloak.tokenParsed as Record<string, unknown> | null;
        }
        return true;
      } catch {
        // fall through to the ROPC refresh-token grant below
      }
    }

    // 2) ROPC session (our own login form): keycloak-js has no tokens, so run
    //    a real grant_type=refresh_token request with the stored refresh token.
    const stored = this.readPersistedTokens();
    if (!stored?.refreshToken) {
      this.clearPersistedTokens();
      return false;
    }
    const body = new HttpParams()
      .set('grant_type', 'refresh_token')
      .set('client_id', KEYCLOAK_CONFIG.clientId)
      .set('refresh_token', stored.refreshToken);
    const headers = new HttpHeaders({ 'Content-Type': 'application/x-www-form-urlencoded' });
    const tokenUrl = `${KEYCLOAK_CONFIG.url}/realms/${KEYCLOAK_CONFIG.realm}/protocol/openid-connect/token`;
    try {
      const response = await firstValueFrom(
        this.http.post<TokenResponse>(tokenUrl, body.toString(), { headers }),
      );
      this.accessToken = response.access_token;
      this.tokenClaims = this.decodeJwt(response.access_token);
      this.persistTokens({
        accessToken: response.access_token,
        // Keycloak may return the same or a rotated refresh token; keep the
        // old one if the response omits it.
        refreshToken: response.refresh_token ?? stored.refreshToken,
        expiresAt: Date.now() + (response.expires_in ?? 300) * 1000,
      });
      // Sync into keycloak-js so logout()/updateToken() stay coherent.
      this.syncKeycloakTokens(response.access_token, response.refresh_token ?? stored.refreshToken);
      this.authState.set(true);
      return true;
    } catch (error) {
      // Refresh token missing/expired/rejected: the session is genuinely over.
      console.warn('ROPC refresh_token grant failed; clearing session', error);
      this.clearPersistedTokens();
      this.accessToken = null;
      this.tokenClaims = null;
      this.authState.set(false);
      return false;
    }
  }

  // --- persisted-token helpers (sessionStorage) --------------------------------

  private persistTokens(tokens: PersistedTokens): void {
    try {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
    } catch (error) {
      console.warn('Failed to persist tokens to sessionStorage', error);
    }
  }

  private readPersistedTokens(): PersistedTokens | null {
    try {
      const raw = sessionStorage.getItem(TOKEN_STORAGE_KEY);
      if (!raw) {
        return null;
      }
      const parsed = JSON.parse(raw) as PersistedTokens;
      return parsed?.accessToken ? parsed : null;
    } catch {
      return null;
    }
  }

  private clearPersistedTokens(): void {
    try {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }

  /** True when a usable (even if expired) persisted session exists — guards stay green; expiry is repaired by refreshToken(). */
  private hasValidPersistedSession(): boolean {
    const stored = this.readPersistedTokens();
    return !!stored?.accessToken;
  }

  /** Restore in-memory auth state from sessionStorage after a page reload. */
  private restorePersistedTokens(): void {
    const stored = this.readPersistedTokens();
    if (!stored) {
      return;
    }
    this.accessToken = stored.accessToken;
    try {
      this.tokenClaims = this.decodeJwt(stored.accessToken);
    } catch {
      this.tokenClaims = null;
    }
    // Do NOT mirror the token into keycloak-js here. keycloak-js was never
    // initialized with these tokens (ROPC login), and populating its
    // token/refreshToken fields makes updateToken()/isTokenExpired() operate
    // on state it does not own — the source of the post-F5 redirect loop.
    // The interceptor's 401 path and the proactive ensureFreshToken() below
    // use the real grant_type=refresh_token request instead.
  }

  /**
   * Proactive expiry repair: when the persisted access token is within 30 s of
   * expiry (or already expired), run the real refresh_token grant BEFORE any
   * API call goes out. Returns true when a usable access token is present.
   * Only clears the session when the refresh token is missing/rejected.
   */
  async ensureFreshToken(): Promise<boolean> {
    const stored = this.readPersistedTokens();
    if (!stored?.accessToken) {
      return false;
    }
    const expiryMs = this.accessExpiryMs(stored);
    if (expiryMs != null && expiryMs - Date.now() > 30_000) {
      return true; // still fresh
    }
    return this.refreshToken();
  }

  /** Access-token expiry in ms epoch, from expiresAt or the JWT exp claim. */
  private accessExpiryMs(tokens: PersistedTokens): number | null {
    if (Number.isFinite(tokens.expiresAt) && tokens.expiresAt > 0) {
      return tokens.expiresAt;
    }
    try {
      const claims = decodeJwtPayload(tokens.accessToken);
      const exp = claims['exp'];
      if (typeof exp === 'number' && exp > 0) {
        return exp * 1000;
      }
    } catch {
      // undecodable token — treat as expired so refresh runs
    }
    return null;
  }

  /**
   * Mirror the ROPC tokens into keycloak-js instance state (no redirect, no
   * server calls) so keycloak.token/tokenParsed/refreshToken are populated for
   * updateToken(), logout() and any keycloak-js-internal reads.
   */
  private syncKeycloakTokens(accessToken?: string, refreshToken?: string): void {
    const kc = this.keycloak as unknown as {
      token?: string;
      refreshToken?: string;
      tokenParsed?: Record<string, unknown> | null;
      timeSkew?: number;
      subject?: string;
    };
    if (accessToken) {
      kc.token = accessToken;
      try {
        kc.tokenParsed = this.decodeJwt(accessToken);
      } catch {
        kc.tokenParsed = null;
      }
    }
    if (refreshToken) {
      kc.refreshToken = refreshToken;
    }
  }

  private customerIdFromClaims(): number | undefined {
    const claims = this.claims();
    const id = claims?.['customer_id'] ?? claims?.['cid'];
    // Keycloak custom attributes arrive as strings; accept numeric strings too
    // so callers never fall back to a bogus id (driver_id = 0 defect fix).
    if (typeof id === 'number' && id > 0) {
      return id;
    }
    if (typeof id === 'string' && /^\d+$/.test(id)) {
      const parsed = Number(id);
      return parsed > 0 ? parsed : undefined;
    }
    return undefined;
  }

  private ageFromDate(dateStr: string): number | null {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) {
      return null;
    }
    const now = new Date();
    let age = now.getFullYear() - d.getFullYear();
    const m = now.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < d.getDate())) {
      age--;
    }
    return age;
  }

  async logout(): Promise<void> {
    // Remove the persisted ROPC token pair FIRST so a failed keycloak.logout()
    // redirect can never leave a live session in sessionStorage.
    this.clearPersistedTokens();
    await this.ensureInitialized();
    await this.keycloak.logout();
  }

  setSelectedRole(role: 'DRIVER' | 'CUSTOMER'): void {
    sessionStorage.setItem(SELECTED_ROLE_KEY, role);
  }

  getSelectedRole(): 'DRIVER' | 'CUSTOMER' | null {
    const value = sessionStorage.getItem(SELECTED_ROLE_KEY);
    return value === 'DRIVER' || value === 'CUSTOMER' ? value : null;
  }

  clearSelectedRole(): void {
    sessionStorage.removeItem(SELECTED_ROLE_KEY);
  }

  setLoginSuccess(): void {
    this.loginSuccessSignal.set(true);
  }

  get loginSuccess(): boolean {
    return this.loginSuccessSignal();
  }

  consumeLoginSuccess(): boolean {
    if (this.loginSuccessSignal()) {
      this.loginSuccessSignal.set(false);
      return true;
    }
    return false;
  }
}