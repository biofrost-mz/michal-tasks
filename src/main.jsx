// SW Force-rebuild hash: 2026-06-22-v6
import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { initGlobalErrorLogging } from './utils/errorLogger.js'
import './styles/tokens.css'
import './styles/ui.css'


// Vite removes the development entry and its dependencies from release builds.
const root = createRoot(document.getElementById('root'))
if (import.meta.env.DEV && new URLSearchParams(location.search).get('trash-demo') === '1') {
  const TrashDemo = lazy(() => import('./dev/TrashDemo.jsx'))
  root.render(<StrictMode><Suspense fallback={null}><TrashDemo /></Suspense></StrictMode>)
} else if (import.meta.env.DEV && new URLSearchParams(location.search).get('tags-demo') === '1') {
  const TagsDemo = lazy(() => import('./dev/TagsDemo.jsx'))
  root.render(<StrictMode><Suspense fallback={null}><TagsDemo /></Suspense></StrictMode>)
} else if (import.meta.env.DEV && new URLSearchParams(location.search).get('team-demo') === '1') {
  const TeamDemo = lazy(() => import('./dev/TeamDemo.jsx'))
  root.render(<StrictMode><Suspense fallback={null}><TeamDemo /></Suspense></StrictMode>)
} else if (import.meta.env.DEV && new URLSearchParams(location.search).get('delivery-demo') === '1') {
  const DeliveryDemo = lazy(() => import('./dev/DeliveryDemo.jsx'))
  root.render(<StrictMode><Suspense fallback={null}><DeliveryDemo /></Suspense></StrictMode>)
} else if (import.meta.env.DEV && new URLSearchParams(location.search).get('workspace-demo') === '1') {
  const SpaceDemo = lazy(() => import('./dev/SpaceDemo.jsx'))
  root.render(<StrictMode><Suspense fallback={null}><SpaceDemo /></Suspense></StrictMode>)
} else if (import.meta.env.DEV && new URLSearchParams(location.search).get('profile-demo') === '1') {
  const ProfileDemo = lazy(() => import('./dev/ProfileDemo.jsx'))
  root.render(<StrictMode><Suspense fallback={null}><ProfileDemo /></Suspense></StrictMode>)
} else if (import.meta.env.DEV && new URLSearchParams(location.search).get('appearance-demo') === '1') {
  const AppearanceDemo = lazy(() => import('./dev/AppearanceDemo.jsx'))
  root.render(<StrictMode><Suspense fallback={null}><AppearanceDemo /></Suspense></StrictMode>)
} else if (import.meta.env.DEV && new URLSearchParams(location.search).get('feedback-demo') === '1') {
  const FeedbackDemo = lazy(() => import('./dev/FeedbackDemo.jsx'))
  root.render(<StrictMode><Suspense fallback={null}><FeedbackDemo /></Suspense></StrictMode>)
} else if (import.meta.env.DEV && new URLSearchParams(location.search).get('design-system') === '1') {
  const DesignLab = lazy(() => import('./dev/DesignLab.jsx'))
  root.render(
    <StrictMode>
      <Suspense fallback={null}><DesignLab /></Suspense>
    </StrictMode>,
  )
} else {
  initGlobalErrorLogging()
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

/* Emergency SW reset: visiting ?reset-sw clears all caches + unregisters SW */
if ('serviceWorker' in navigator && new URLSearchParams(location.search).has('reset-sw')) {
  Promise.all([
    navigator.serviceWorker.getRegistrations().then(regs => Promise.all(regs.map(r => r.unregister()))),
    caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k)))),
  ]).then(() => { location.replace(location.pathname) })
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  let refreshing = false;
  let updateReadyDispatched = false;
  const swBase = import.meta.env.BASE_URL || '/';
  const swScope = swBase.endsWith('/') ? swBase : `${swBase}/`;
  const swUrl = `${swScope}sw.js`;

  // Znovu načíst jen při výměně verze. První instalace (žádný předchozí worker)
  // stránku převezme bez načtení, aby se při prvním otevření nic neztratilo.
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing || !hadController) return;
    refreshing = true;
    window.location.reload();
  });

  const notifyUpdateReady = (registration) => {
    if (updateReadyDispatched) return;
    updateReadyDispatched = true;
    const updateSW = () => {
      registration.waiting?.postMessage({ type: 'SKIP_WAITING' });
    };
    window.__appUpdate = updateSW;
    window.dispatchEvent(new CustomEvent('app:update-ready', { detail: { updateSW } }));
  };

  navigator.serviceWorker.register(swUrl, { scope: swScope }).then((registration) => {
    // Nová verze čekala už při startu: nic ještě není rozepsané, použije se hned.
    if (registration.waiting && navigator.serviceWorker.controller) {
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }

    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      if (!worker) return;

      worker.addEventListener('statechange', () => {
        if (worker.state !== 'installed') return;
        if (navigator.serviceWorker.controller) {
          notifyUpdateReady(registration);
        } else {
          window.dispatchEvent(new CustomEvent('app:offline-ready'));
        }
      });
    });

    registration.update().catch(() => {});
    // Dlouho otevřená aplikace (iPhone PWA) zkontroluje novou verzi při návratu do popředí.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration.update().catch(() => {});
    });
  }).catch((error) => {
    console.warn('SW registration failed:', error);
  });

}
