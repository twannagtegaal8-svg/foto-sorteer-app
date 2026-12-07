import '@fontsource-variable/bricolage-grotesque';
import './style.css';
import { startApp } from './ui/shell';
startApp(document.getElementById('app')!);

// Keep the site on the device for faster and offline use (production only, so development always shows the latest code).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).catch(() => undefined); });
}
