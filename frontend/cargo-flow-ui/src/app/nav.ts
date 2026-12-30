import { Route } from '@angular/router';

/**
 * Single source of truth for the shell sidebar.
 * Every `link` here must resolve to a real route in `app.routes.ts`;
 * `nav.spec.ts` fails the build if a dead link is added.
 */
export interface NavItem {
  label: string;
  link: string;
  icon: string;
  roles?: string[];
}

export const NAV_ITEMS: NavItem[] = [
  { label: 'داشبورد', link: '/dashboard', icon: 'dashboard' },
  { label: 'ثبت سفارش جدید', link: '/customer/new-order', icon: 'new-order', roles: ['CUSTOMER'] },
  { label: 'مدیریت و پیگیری سفارش‌ها', link: '/customer/order-tracking', icon: 'tracking', roles: ['CUSTOMER'] },
  { label: 'مدیریت آدرس‌های پرکاربرد', link: '/customer/addresses', icon: 'addresses', roles: ['CUSTOMER'] },
  { label: 'صورت‌حساب و پرداخت‌ها', link: '/customer/billing', icon: 'billing', roles: ['CUSTOMER'] },
  { label: 'بازارچه بارهای موجود', link: '/driver/marketplace', icon: 'marketplace', roles: ['DRIVER'] },
  { label: 'سفر فعال و نقشه', link: '/driver/active-trip', icon: 'active-trip', roles: ['DRIVER'] },
  { label: 'وضعیت آماده‌به‌کار', link: '/driver/ready-status', icon: 'ready-status', roles: ['DRIVER'] },
  { label: 'کیف پول و درآمدها', link: '/driver/wallet', icon: 'wallet', roles: ['DRIVER'] },
];

/** All concrete (parameter-free) paths registered in the router, e.g. `/customer/billing`. */
export function registeredRoutePaths(routes: Route[]): Set<string> {
  const paths = new Set<string>();
  const walk = (items: Route[], prefix: string): void => {
    for (const item of items) {
      if (item.path === undefined || item.path.includes(':')) {
        continue;
      }
      const full = item.path === '' ? prefix : `${prefix}/${item.path}`.replace(/\/{2,}/g, '/');
      paths.add(full === '' ? '/' : full);
      if (item.children) {
        walk(item.children, full);
      }
    }
  };
  walk(routes, '');
  return paths;
}

/** Drop nav entries that have no matching route, so the sidebar can never render a dead link. */
export function resolvableNavItems(items: NavItem[], routes: Route[]): NavItem[] {
  const registered = registeredRoutePaths(routes);
  return items.filter((item) => registered.has(item.link));
}
