import '@fontsource-variable/instrument-sans';
import './styles/order.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/layout.css';
import './styles/views-start.css';
import './styles/views-app.css';
import './styles/views-more.css';
import './styles/motion.css';
import { startApp } from './ui/shell';
startApp(document.getElementById('app')!);

// Keep the site on the device for faster and offline use (production only, so development always shows the latest code).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).catch(() => undefined); });
}
