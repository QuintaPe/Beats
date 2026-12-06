import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import './styles/global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router';
import { ToastProvider } from './components/Toast';
import { PlayerProvider } from './features/player/PlayerProvider';
import { queryClient } from './app/queryClient';
import { router } from './app/router';

// El reproductor envuelve al router: la música sigue sonando al navegar entre páginas.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <PlayerProvider>
          <RouterProvider router={router} />
        </PlayerProvider>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
