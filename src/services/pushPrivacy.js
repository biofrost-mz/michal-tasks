// The page and service worker share this device setting. Never store notification data.
const store = "zentero-device-settings-v1";
const marker = "/__zentero_settings__/private-push";

export async function readPushPrivacy() {
  const cache = await caches.open(store);
  return !!(await cache.match(marker));
}

export async function writePushPrivacy(hidden) {
  const cache = await caches.open(store);
  if (hidden) await cache.put(marker, new Response("1"));
  else await cache.delete(marker);
  if ((await readPushPrivacy()) !== hidden)
    throw Error("Volbu soukromí nelze ověřit.");
}

export async function displayPush(registration, data) {
  let hidden = true;
  try {
    hidden = await readPushPrivacy();
  } catch {
    // When the device setting cannot be read, avoid disclosing any task text.
  }
  return registration.showNotification(
    hidden ? "Zentero" : (data.title ?? "Zentero"),
    {
      body: hidden
        ? "Nové upozornění"
        : (data.body ?? "Máš úkoly ke zpracování."),
      icon: "/icon-192.png",
      badge: "/badge-monochrome-96.png", // bílý znak na průhledném pozadí (Android stavová lišta)
      tag: data.tag ?? "mt-push",
      data: { url: data.data?.url ?? "/" },
    },
  );
}
