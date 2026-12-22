/** Zeptá se serveru na novou verzi: current | ready | unsupported | failed. */
export async function checkForUpdate(nav = navigator) {
  try {
    const registration = await nav.serviceWorker?.getRegistration();
    if (!registration) return "unsupported";
    await registration.update();
    return registration.installing || registration.waiting ? "ready" : "current";
  } catch {
    return "failed";
  }
}
