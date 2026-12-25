import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { applyDocumentLang, readStoredLang } from './lib/i18n/core';
import './index.css';
import './mobile.css';
import './coach.css';
import './owner.css';
import './routine.css';
import './i18n.css';
import './muscle-studio.css';

/* Apply the saved language before the first React paint, so a Persian device
   never flashes the left-to-right layout. index.html already did this inline
   for the boot splash; this keeps it authoritative for the app itself. */
applyDocumentLang(readStoredLang());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
