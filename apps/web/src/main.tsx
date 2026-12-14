// Archivo con eje de ancho (titulares condensados) y su cursiva; IBM Plex Mono solo en los pesos que se usan.
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import './styles/global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router';
import { ToastProvider } from './components/Toast';
import { PlayerProvider } from './features/player/PlayerProvider';
import { queryClient } from './app/queryClient';
import { router } from './app/router';

// Metadatos del HTML inicial (por defecto o inyectados en el edge): cada página declara los suyos con <Seo>, así que
// se retiran para no duplicar descripción ni Open Graph.
document.head.querySelectorAll('[data-head]').forEach((el) => el.remove());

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
