import { fontCss, REPORT_CSS } from '@booster/core';
import { createRoot } from 'react-dom/client';
import { App } from './app.js';
import './style.css';

const report = document.createElement('style');
report.textContent = fontCss('/') + REPORT_CSS;
document.head.prepend(report);

createRoot(document.getElementById('app')!).render(<App />);
