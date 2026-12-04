// Promemoria dei vaccini: SOLO su questo dispositivo (localStorage), mai sincronizzati.
// Contiene { key (kidId:scheduleId), dueAt (ms), notified }: nessun nome né dato sanitario in chiaro.
const KEY = 'lunibu:vaccine-reminders';

export function loadReminders() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((r) => r && typeof r.key === 'string' && typeof r.dueAt === 'number').map((r) => ({ key: r.key, dueAt: r.dueAt, notified: !!r.notified })) : [];
  } catch { return []; }
}
export function saveReminders(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage non disponibile */ }
}
