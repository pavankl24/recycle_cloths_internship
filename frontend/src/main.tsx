import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { AuthProvider } from './auth/AuthContext';
import { ToastProvider } from './components/ui';
// Self-hosted fonts (no third-party requests; font-display: swap keeps text visible).
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/fraunces/wght.css';
import './index.css';
import { notifyPermission, registerServiceWorker } from './lib/browserNotify';
import { WakeUpNotice } from './components/WakeUpNotice';

// Notifications already allowed on an earlier visit: register the service worker now.
if (notifyPermission() === 'granted') void registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
        <WakeUpNotice />
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
