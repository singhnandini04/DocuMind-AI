// Purpose: Detects service-worker updates and triggers app refresh.

import { useEffect, useRef } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

export function usePWAUpdate() {
  const timer = useRef();
  useEffect(() => () => clearInterval(timer.current), []);
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Check for a new version once an hour — cheap, and catches
      // updates for users who keep a tab open for a long time.
      if (registration) {
        clearInterval(timer.current);
        timer.current = setInterval(() => registration.update().catch(() => {}), 60 * 60 * 1000);
      }
    },
  });

  return { needRefresh, offlineReady, updateServiceWorker };
}
