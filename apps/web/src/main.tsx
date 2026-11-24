import '@fontsource-variable/heebo';
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import { restoreSession } from './auth/session.ts';

// Log in again from the refresh cookie (if any) while the app loads.
void restoreSession();

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
