import { createRoot } from 'react-dom/client';
import App from './App.js';
import './index.css';

// Register PWA Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        // SW registered safely
      })
      .catch((error) => {
        // Silently catch registration errors in dev
      });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
