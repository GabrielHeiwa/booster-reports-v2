import { Logo } from './icons.js';
import { go, type Route, useRoute } from './route.js';

const AREAS: [Route, string][] = [
  ['modelos', 'Modelos'],
  ['meus', 'Salvos'],
  ['fila', 'Fila'],
];

/** Barra das telas fora do editor. */
export function TopBar() {
  const route = useRoute();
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
    </header>
  );
}
