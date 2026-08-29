import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import { App } from './App';

// An earlier build persisted the BYOK key to localStorage, which violates the
// nothing-persists guarantee. Scrub it on boot for anyone who ran that build.
try { localStorage.removeItem('privacychecker_byok_key'); } catch { /* storage unavailable — nothing to scrub */ }

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
