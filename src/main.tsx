import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import * as Sentry from '@sentry/react';
import {MotionConfig} from 'motion/react';
import {ErrorBoundary} from 'react-error-boundary';
import {ErrorFallback} from './components/ErrorBoundary';
import App from './App.tsx';
import './lib/analytics';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary FallbackComponent={ErrorFallback}>
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </ErrorBoundary>
  </StrictMode>,
);

// Initialize Sentry after root renders to avoid blocking the critical path.
// The DSN would normally be set here, but we configure via environment
// variable VITE_SENTRY_DSN. If absent, Sentry is not initialized so the
// critical path stays lean (matching the PostHog lazy-loading pattern).
if (import.meta.env.VITE_SENTRY_DSN) {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    // Set dist tag to match Vite build hash for source map lookup.
    release: import.meta.env.VITE_APP_VERSION,
    environment: import.meta.env.MODE,
    // Capture console and unhandled rejections.
    debug: import.meta.env.DEV,
  });
}
