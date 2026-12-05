import { Component, signal, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService, UserProfile } from './auth/auth.service';
import { StatusToastComponent } from './shared/status-toast/status-toast.component';
import { NAV_ITEMS, NavItem, resolvableNavItems } from './nav';
import { routes } from './app.routes';

@Component({
  selector: 'app-root',
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive, StatusToastComponent],
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App implements OnInit, OnDestroy {
  protected readonly showShell = signal(true);
  protected readonly authService = inject(AuthService);
  protected readonly profileOpen = signal(false);
  protected readonly profile = signal<UserProfile | null>(null);
  protected readonly isAuthed = signal(false);

  protected readonly navItems: NavItem[] = resolvableNavItems(NAV_ITEMS, routes);

  private subscription?: { unsubscribe: () => void };

  constructor(private readonly router: Router) {}

  ngOnInit(): void {
    this.updateShell();
    this.subscription = this.router.events.subscribe(() => this.updateShell());
    void this.refreshAuthState();
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }

  private async refreshAuthState(): Promise<void> {
    const authenticated = await this.authService.init();
    this.isAuthed.set(authenticated);
    this.profile.set(authenticated ? this.authService.getProfile() : null);
  }

  private updateShell(): void {
    const url = this.router.url.split('?')[0];
    this.showShell.set(url !== '/login' && url !== '/business' && url !== '/gateway');
  }

  get profileInitials(): string {
    const p = this.profile();
    if (!p) {
      return 'OP';
    }
    const first = p.firstName?.charAt(0) ?? '';
    const last = p.lastName?.charAt(0) ?? '';
    return (first + last) || p.username?.slice(0, 2).toUpperCase() || 'OP';
  }

  toggleProfile(): void {
    this.profileOpen.update((value) => !value);
  }

  openNewOrder(): void {
    void this.router.navigate(['/customer/new-order']);
  }

  onProfileClick(): void {
    if (!this.authService.isAuthenticated) {
      this.router.navigate(['/business']);
      return;
    }
    this.router.navigate(['/profile']);
  }

  logout(): void {
    this.profileOpen.set(false);
    void this.authService.logout().finally(() => {
      this.isAuthed.set(false);
      this.profile.set(null);
      this.router.navigate(['/login']);
    });
  }
}