import { applyEventEndpoint } from './ax-free-config.js';

function trackApplicationClick(event) {
  if (!applyEventEndpoint || (event.type === 'auxclick' && event.button !== 1)) return;
  const anchor = event.target.closest?.('a[data-application-tracking]');
  if (!anchor) return;
  const position = /\/ax-apply\/go\/(header|closing)\/?$/.exec(new URL(anchor.href).pathname)?.[1];
  if (!position) return;
  const payload = JSON.stringify({ action: 'event', kind: 'click', position });
  if (!navigator.sendBeacon?.(applyEventEndpoint, payload)) {
    fetch(applyEventEndpoint, { method: 'POST', body: payload, mode: 'no-cors',
      credentials: 'omit', keepalive: true }).catch(() => {});
  }
}

document.addEventListener('click', trackApplicationClick);
document.addEventListener('auxclick', trackApplicationClick);
