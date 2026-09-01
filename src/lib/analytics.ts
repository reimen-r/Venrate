const POSTHOG_KEY = import.meta.env.VITE_POSTHOG_KEY;

function initPostHog() {
  return import('posthog-js').then(({ default: posthog }) => {
    posthog.init(POSTHOG_KEY, {
      api_host: 'https://us.i.posthog.com',
      capture_pageview: true,
      capture_pageleave: true,
      persistence: 'localStorage',
    });
  });
}

if (POSTHOG_KEY) {
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(() => initPostHog(), { timeout: 3000 });
  } else {
    setTimeout(() => initPostHog(), 3000);
  }
}