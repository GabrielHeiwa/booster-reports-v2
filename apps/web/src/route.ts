import { useSyncExternalStore } from 'react';

const ROUTES = ['modelos', 'editor', 'pdf', 'fila', 'meus'] as const;
export type Route = (typeof ROUTES)[number];

const current = (): Route => ROUTES.find((route) => location.hash === `#/${route}`) ?? 'modelos';

const subscribe = (listener: () => void) => {
  addEventListener('hashchange', listener);
  return () => removeEventListener('hashchange', listener);
};

export const useRoute = (): Route => useSyncExternalStore(subscribe, current);
export const go = (route: Route): void => void (location.hash = `/${route}`);
