import { NAV_ITEMS, registeredRoutePaths, resolvableNavItems } from './nav';
import { routes } from './app.routes';

describe('sidebar navigation', () => {
  it('should not expose any dead links', () => {
    const registered = registeredRoutePaths(routes);
    const dead = NAV_ITEMS.filter((item) => !registered.has(item.link));
    expect(dead.length).toBe(0);
    expect(dead.map((item) => item.link)).toEqual([]);
  });

  it('should resolve only navigable items', () => {
    const valid = resolvableNavItems(NAV_ITEMS, routes);
    expect(valid.length).toBe(NAV_ITEMS.length);
  });
});