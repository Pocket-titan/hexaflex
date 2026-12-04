import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { ThemeToggle } from './components/ThemeToggle.tsx';
import { GamePage } from './pages/GamePage.tsx';
import { Home } from './pages/Home.tsx';
import './styles.css';

const router = createBrowserRouter([
  { path: '/', element: <Home /> },
  { path: '/:id', element: <GamePage /> },
  { path: '*', element: <Home /> },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeToggle />
    <RouterProvider router={router} />
  </StrictMode>
);
