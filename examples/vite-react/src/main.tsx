import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@hieudev89/pdf-layered-viewer/styles.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
