import type { BlockType } from '@booster/core';

const PATHS = {
  header: 'M3 4h18v6H3zM3 15h12M3 20h8',
  text: 'M4 6V4h16v2M12 4v16M9 20h6',
  fields: 'M3 5h8v6H3zM13 5h8v6h-8zM3 14h8v6H3zM13 14h8v6h-8z',
  table: 'M3 4h18v16H3zM3 10h18M3 15h18M10 4v16',
  chart: 'M4 4v16h16M8 16v-5M12 16V8M16 16v-3',
  columns: 'M3 4h7v16H3zM14 4h7v16h-7z',
  signature: 'M3 17c3-8 6-12 7-9s-4 9-1 8 3-5 5-4 0 4 2 4 3-1 5-2M3 21h18',
  code: 'M4 5v14M8 5v14M11 5v14M15 5v14M17 5v14M20 5v14',
  image: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M15.5 8.5h.01',
  pageBreak: 'M6 3v6h12V3M6 21v-6h12v6M3 12h2M8 12h3M13 12h3M19 12h2',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  remove: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  grab: 'M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01',
  plus: 'M12 5v14M5 12h14',
  undo: 'M8 5L4 9l4 4M4 9h10a6 6 0 010 12h-3',
  redo: 'M16 5l4 4-4 4M20 9H10a6 6 0 000 12h3',
  pdf: 'M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  download: 'M12 4v11M7 11l5 5 5-5M4 20h16',
  worker:
    'M12 15a3 3 0 100-6 3 3 0 000 6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2',
} satisfies Record<BlockType, string> & Record<string, string>;

export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
    <path d={PATHS[name]} strokeWidth={name === 'grab' ? 2.6 : undefined} />
  </svg>
);

export const Logo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 2h14a2 2 0 012 2v18l-3-2-3 2-3-2-3 2-3-2-3 2V4a2 2 0 012-2z" fill="var(--fill)" />
    <path d="M7 7h10M7 11.5h6" stroke="#fff" strokeWidth="2" />
    <path d="M7 16h10" stroke="#ffe27a" strokeWidth="2.6" />
  </svg>
);
