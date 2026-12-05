import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { AuthService, UserProfile } from './auth/auth.service';

/**
 * Keycloak-free stub: App boots by calling AuthService.init(), which would otherwise
 * reach a live Keycloak and make unit tests depend on infrastructure.
 */
class FakeAuthService {
  authenticated = false;
  roles: string[] = [];

  async init(): Promise<boolean> {
    return this.authenticated;
  }
  isLoggedIn(): boolean {
    return this.authenticated;
  }
  get isAuthenticated(): boolean {
    return this.authenticated;
  }
  hasRole(role: string): boolean {
    return this.roles.includes(role.toUpperCase());
  }
  getProfile(): UserProfile | null {
    return null;
  }
  async logout(): Promise<void> {}
}

describe('App shell', () => {
  let auth: FakeAuthService;

  beforeEach(async () => {
    auth = new FakeAuthService();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), provideHttpClient(), { provide: AuthService, useValue: auth }],
    })
      .compileComponents();
  });

  async function renderShell(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('should create the app', () => {
    expect(TestBed.createComponent(App).componentInstance).toBeTruthy();
  });

  it('should render the shell brand and the dashboard link', async () => {
    const compiled = await renderShell();
    expect(compiled.textContent).toContain('Cargo-Flow');
    expect(compiled.querySelector('aside')).toBeTruthy();
    expect(compiled.querySelector('a[href="/dashboard"]')).toBeTruthy();
  });

  it('should not render a sidebar link that has no route', async () => {
    const compiled = await renderShell();
    const hrefs = [...compiled.querySelectorAll('aside a[href]')].map((a) => a.getAttribute('href'));
    expect(hrefs).not.toContain('/shipments');
    expect(hrefs).not.toContain('/fleet');
    expect(hrefs).not.toContain('/deliveries');
    expect(hrefs).not.toContain('/hubs');
  });

  it('should hide role-only links from an anonymous visitor', async () => {
    const compiled = await renderShell();
    expect(compiled.querySelector('a[href="/customer/new-order"]')).toBeNull();
  });

  it('should show customer links once a CUSTOMER is authenticated', async () => {
    auth.authenticated = true;
    auth.roles = ['CUSTOMER'];
    const compiled = await renderShell();
    expect(compiled.querySelector('a[href="/customer/new-order"]')).toBeTruthy();
  });

  it('should hide the shell on the login page', async () => {
    await TestBed.inject(Router).navigate(['/login']);
    const compiled = await renderShell();
    expect(compiled.querySelector('aside')).toBeNull();
  });
});
