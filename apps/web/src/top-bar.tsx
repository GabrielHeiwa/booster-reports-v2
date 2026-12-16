import { Logo } from './icons.js';
import { go, type Route, useRoute } from './route.js';
import { logout, useStore } from './store.js';

const AREAS: [Route, string][] = [
  ['modelos', 'Modelos'],
  ['meus', 'Salvos'],
  ['fila', 'Fila'],
];

/** Barra das telas fora do editor. */
export function TopBar() {
  const route = useRoute();
  const user = useStore((state) => state.session?.user);
  return (
    <header className="top">
      <div className="brand">
        <Logo />
        <span>Booster Reports</span>
      </div>
      <nav className="seg" aria-label="Áreas">
        {AREAS.map(([area, name]) => (
          <button key={area} onClick={() => go(area)} aria-current={route === area ? 'page' : undefined}>
            {name}
          </button>
        ))}
      </nav>
      <div className="sp" />
      {user ? (
        <>
          <span className="state">{user.name}</span>
          <button className="btn" onClick={() => void logout()}>
            Sair
          </button>
        </>
      ) : (
        <button className="btn" onClick={() => useStore.setState({ login: {} })}>
          Entrar
        </button>
      )}
    </header>
  );
}
