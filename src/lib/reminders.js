// Utilità condivise dai promemoria (temperatura, vaccini): notifica dopo consenso e download .ics.
import { buildIcs } from './fever.js';

export async function showNotification(title, body, tag = 'lunibu-fever') {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg?.showNotification) await reg.showNotification(title, { body, tag });
    else new Notification(title, { body, tag });
  } catch { /* le notifiche sono facoltative */ }
}

/** Chiede il permesso solo se non ancora deciso. Ritorna 'granted' | 'denied' | 'unsupported'. */
export async function askNotifications() {
  if (typeof Notification === 'undefined') return 'unsupported';
  let p = Notification.permission;
  if (p === 'default') { try { p = await Notification.requestPermission(); } catch { p = 'denied'; } }
  return p === 'granted' ? 'granted' : 'denied';
}

export function downloadIcs(at, lang, opts = {}) {
  const text = buildIcs({ at, lang, ...opts });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
  a.download = 'lunibu-promemoria.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
