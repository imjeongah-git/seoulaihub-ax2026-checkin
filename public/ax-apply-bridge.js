import { applyEventEndpoint, applicationDestination } from './ax-free-config.js';

const route = /^\/ax-apply\/go\/(header|closing)\/?$/.exec(location.pathname);
const link = document.getElementById('applicationLink');
const target = applicationDestination || link.href;
link.href = target;

if (route) {
  try {
    if (applyEventEndpoint) {
      const payload = JSON.stringify({ action: 'event', kind: 'redirect', position: route[1] });
      if (!navigator.sendBeacon?.(applyEventEndpoint, payload)) {
        fetch(applyEventEndpoint, { method: 'POST', body: payload, mode: 'no-cors',
          credentials: 'omit', keepalive: true }).catch(() => {});
      }
    }
  } finally {
    location.replace(target);
  }
}
