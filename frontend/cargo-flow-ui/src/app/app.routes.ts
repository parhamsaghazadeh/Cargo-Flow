import { Routes } from '@angular/router';
import { Dashboard } from './dashboard/dashboard';
import { Login } from './login/login';
import { CustomerGuard } from './auth/customer.guard';
import { DriverGuard } from './auth/driver.guard';
import { AuthGuard } from './auth/auth.guard';
import { Gateway } from './gateway/gateway';

export const routes: Routes = [
  { path: '', pathMatch: 'full', component: Dashboard },
  { path: 'login', component: Login },
  { path: 'dashboard', component: Dashboard },
  { path: 'business', component: Gateway },
  { path: 'gateway', component: Gateway },
  {
    path: 'customer-dashboard',
    canActivate: [CustomerGuard],
    loadComponent: () => import('./customer-dashboard/customer-dashboard').then((m) => m.CustomerDashboard),
  },
  {
    path: 'driver-dashboard',
    canActivate: [DriverGuard],
    loadComponent: () => import('./driver-dashboard/driver-dashboard').then((m) => m.DriverDashboard),
  },
  {
    path: 'profile',
    canActivate: [AuthGuard],
    loadComponent: () => import('./profile/profile').then((m) => m.Profile),
  },
  {
    path: 'customer/new-order',
    canActivate: [CustomerGuard],
    loadComponent: () =>
      import('./pages/customer-pages/new-order/customer-new-order').then((m) => m.CustomerNewOrder),
  },
  {
    path: 'customer/order-tracking',
    canActivate: [CustomerGuard],
    loadComponent: () =>
      import('./pages/customer-pages/order-tracking/customer-order-tracking').then(
        (m) => m.CustomerOrderTracking,
      ),
  },
  {
    path: 'customer/addresses',
    canActivate: [CustomerGuard],
    loadComponent: () =>
      import('./pages/customer-pages/addresses/customer-addresses').then((m) => m.CustomerAddresses),
  },
  {
    path: 'customer/billing',
    canActivate: [CustomerGuard],
    loadComponent: () =>
      import('./pages/customer-pages/billing/customer-billing').then((m) => m.CustomerBilling),
  },
  {
    path: 'driver/marketplace',
    canActivate: [DriverGuard],
    loadComponent: () =>
      import('./pages/driver-pages/marketplace/driver-marketplace').then((m) => m.DriverMarketplace),
  },
  {
    path: 'driver/active-trip',
    canActivate: [DriverGuard],
    loadComponent: () =>
      import('./pages/driver-pages/active-trip/driver-active-trip').then((m) => m.DriverActiveTrip),
  },
  {
    path: 'driver/ready-status',
    canActivate: [DriverGuard],
    loadComponent: () =>
      import('./pages/driver-pages/ready-status/driver-ready-status').then((m) => m.DriverReadyStatus),
  },
  {
    path: 'driver/wallet',
    canActivate: [DriverGuard],
    loadComponent: () => import('./pages/driver-pages/wallet/driver-wallet').then((m) => m.DriverWallet),
  },
];