import { supabase } from "../supabase.js";

const vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

// A browser subscription by itself says nothing about the active account or workspace.
export async function inspectDevice(userId, workspaceId, key = vapidKey) {
  if (
    !("Notification" in window) ||
    !navigator.serviceWorker?.getRegistration ||
    !("PushManager" in window)
  )
    return { phase: "unsupported" };
  if (Notification.permission === "denied") return { phase: "denied" };
  if (!key) return { phase: "configuration" };
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg?.active || !reg.pushManager) return { phase: "unregistered" };
  const sub = await reg.pushManager.getSubscription();
  if (!sub || Notification.permission !== "granted")
    return { phase: "off", reg };
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("id,workspace_id,endpoint")
    .eq("user_id", userId);
  if (error) throw error;
  const row = data?.find((r) => r.endpoint === sub.endpoint);
  if (!row) return { phase: "off", reg };
  return { phase: row.workspace_id === workspaceId ? "on" : "other", reg, row };
}

export async function enableDevice(userId, workspaceId, reg, key = vapidKey) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted")
    return permission === "denied" ? "denied" : "dismissed";
  const existing = await reg.pushManager.getSubscription();
  const sub =
    existing ||
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key),
    }));
  try {
    const { endpoint, keys } = sub.toJSON();
    const { error } = await supabase.from("push_subscriptions").upsert(
      {
        user_id: userId,
        workspace_id: workspaceId,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
      },
      { onConflict: "user_id,endpoint" },
    );
    if (error) throw error;
  } catch (error) {
    if (!existing) await sub.unsubscribe().catch(() => {});
    throw error;
  }
  return "on";
}

export async function disableDevice(userId, workspaceId, { reg, row }) {
  const sub = await reg.pushManager.getSubscription();
  if (
    !row ||
    row.workspace_id !== workspaceId ||
    row.endpoint !== sub?.endpoint
  )
    throw Error("Odběr se změnil.");
  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("id", row.id)
    .eq("user_id", userId)
    .eq("workspace_id", workspaceId)
    .select("id")
    .single();
  if (error) throw error;
  if (!(await sub.unsubscribe()) && (await reg.pushManager.getSubscription()))
    throw Error("Odběr v prohlížeči zůstal aktivní.");
}
