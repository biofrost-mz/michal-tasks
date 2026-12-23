// Klepnutí na upozornění: společné pro service worker i aplikaci.
export function taskFromUrl(url, origin) {
  try {
    const target = new URL(url, origin);
    return target.origin === origin ? target.searchParams.get("task") : null;
  } catch {
    return null;
  }
}

function safePath(url, origin) {
  try {
    const target = new URL(url ?? "/", origin);
    return target.origin === origin ? target.pathname + target.search + target.hash : "/";
  } catch {
    return "/";
  }
}

export async function openFromNotification(clients, url, origin) {
  const path = safePath(url, origin);
  const [client] = await clients.matchAll({ type: "window", includeUncontrolled: true });
  if (!client) return clients.openWindow(path);
  try { await client.focus(); } catch { /* odkaz se předá i tak */ }
  client.postMessage({ type: "OPEN_LINK", url: path });
  return client;
}
