import { Suspense, StrictMode, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { isMiniCompanionWindow } from './platform/desktop.js';

const App = lazy(() => import('./App.js'));
const MiniCompanionApp = lazy(() =>
  import('./components/MiniCompanion/MiniCompanionApp.js').then((m) => ({
    default: m.MiniCompanionApp,
  }))
);

const isMini = isMiniCompanionWindow();
if (isMini) {
  document.documentElement.classList.add('ea-mini-window');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      {isMini ? <MiniCompanionApp /> : <App />}
    </Suspense>
  </StrictMode>
);
