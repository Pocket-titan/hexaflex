import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { ThemeToggle } from './components/ThemeToggle.tsx';
import { installAudioUnlock } from './lib/sounds.ts';
import { GamePage } from './pages/GamePage.tsx';
import { Home } from './pages/Home.tsx';
import './styles.css';

// When served from a subpath (BASE_PATH, e.g. GitHub Pages), routes live under it.
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

const router = createBrowserRouter(
  [
    { path: '/', element: <Home /> },
    { path: '/:id', element: <GamePage /> },
    { path: '*', element: <Home /> },
  ],
  { basename }
);

installAudioUnlock();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeToggle />
    <RouterProvider router={router} />
  </StrictMode>
);
