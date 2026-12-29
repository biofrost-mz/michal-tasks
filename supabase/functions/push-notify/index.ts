import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { deliver } from "../_shared/delivery.ts";
import { isValidCronRequest, buildCorsHeaders, jsonResponse } from "../_shared/ai.ts";
import { digestDue, reminderSince, reminderUntil } from "../_shared/schedule.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY")!;
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY")!;
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@tasks.zichmichal.cz";

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

function b64urlDecode(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(s.length + (4 - s.length % 4) % 4, "=");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function b64urlEncode(buf: ArrayBuffer | Uint8Array): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf.buffer : buf)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function concat(...arrays: Uint8Array[]): Uint8Array {
  const len = arrays.reduce((a, b) => a + b.length, 0);
  const out = new Uint8Array(len);
  let off = 0;
  for (const a of arrays) { out.set(a, off); off += a.length; }
  return out;
}

// Deno's newer lib types `Uint8Array` as `Uint8Array<ArrayBufferLike>`, which TS
// no longer accepts where an ArrayBuffer-backed `BufferSource`/`BodyInit` is
// required (Web Crypto, fetch). These arrays are always ArrayBuffer-backed at
// runtime, so coerce to the concrete generic.
function bs(u: Uint8Array): Uint8Array<ArrayBuffer> {
  return u as Uint8Array<ArrayBuffer>;
}

async function hkdfExtract(salt: Uint8Array, ikm: Uint8Array): Promise<Uint8Array> {
  const saltKey = await crypto.subtle.importKey("raw", bs(salt), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", saltKey, bs(ikm)));
}

async function hkdfExpand(prk: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const prkKey = await crypto.subtle.importKey("raw", bs(prk), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const result = new Uint8Array(length);
  let t = new Uint8Array(0);
  let offset = 0;
  for (let i = 1; offset < length; i++) {
    const block = new Uint8Array(await crypto.subtle.sign("HMAC", prkKey, bs(concat(t, info, new Uint8Array([i])))));
    const take = Math.min(block.length, length - offset);
    result.set(block.slice(0, take), offset);
    t = block;
    offset += take;
  }
  return result;
}

async function makeVapidJwt(audience: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const enc = (obj: unknown) => b64urlEncode(new TextEncoder().encode(JSON.stringify(obj)));
  const header = enc({ typ: "JWT", alg: "ES256" });
  const payload = enc({ aud: audience, exp: now + 43200, sub: VAPID_SUBJECT });
  const sigInput = `${header}.${payload}`;
  const pubBytes = b64urlDecode(VAPID_PUBLIC_KEY);
  const jwk = {
    kty: "EC", crv: "P-256",
    x: b64urlEncode(pubBytes.slice(1, 33).buffer),
    y: b64urlEncode(pubBytes.slice(33, 65).buffer),
    d: VAPID_PRIVATE_KEY,
    ext: true,
  };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(sigInput));
  return `${sigInput}.${b64urlEncode(sig)}`;
}

interface PushPayload {
  title: string;
  body: string;
  tag: string;
  data?: Record<string, string>;
}

interface DirectNotification {
  taskId: string;
  remindAt: string;
  userId: string;
  workspaceId: string;
  payload: PushPayload;
}

async function sendPush(endpoint: string, p256dh: string, auth: string, payload: PushPayload): Promise<number> {
  const enc = new TextEncoder();
  const authBytes = b64urlDecode(auth);
  const subPubBytes = b64urlDecode(p256dh);

  const subscriberPubKey = await crypto.subtle.importKey(
    "raw", bs(subPubBytes), { name: "ECDH", namedCurve: "P-256" }, false, []
  );

  const ephemeral = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const ephPubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", ephemeral.publicKey));

  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "ECDH", public: subscriberPubKey }, ephemeral.privateKey, 256
  ));

  const salt = crypto.getRandomValues(new Uint8Array(16));

  // RFC 8291: IKM = HKDF-Expand(HKDF-Extract(auth, ecdh_secret), "WebPush: info\0" || ua_pub || as_pub, 32)
  const prkForIkm = await hkdfExtract(authBytes, ecdhSecret);
  const ikmInfo = concat(enc.encode("WebPush: info\0"), subPubBytes, ephPubRaw);
  const ikm = await hkdfExpand(prkForIkm, ikmInfo, 32);

  const prk2 = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(prk2, concat(enc.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])), 16);
  const nonce = await hkdfExpand(prk2, concat(enc.encode("Content-Encoding: nonce\0"), new Uint8Array([1])), 12);

  const plaintext = enc.encode(JSON.stringify(payload));
  const padded = concat(plaintext, new Uint8Array([2])); // last-record delimiter

  const aesKey = await crypto.subtle.importKey("raw", bs(cek), { name: "AES-GCM" }, false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: bs(nonce) }, aesKey, bs(padded)));

  // aes128gcm content header: salt(16) || rs_uint32be(4) || keyid_len(1) || keyid || ciphertext
  const rsBytes = new Uint8Array(4);
  new DataView(rsBytes.buffer).setUint32(0, 4096, false);
  const body = concat(salt, rsBytes, new Uint8Array([ephPubRaw.length]), ephPubRaw, ciphertext);

  const url = new URL(endpoint);
  const jwt = await makeVapidJwt(`${url.protocol}//${url.host}`);

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Authorization": `vapid t=${jwt},k=${VAPID_PUBLIC_KEY}`,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      "TTL": "86400",
      "Urgency": "normal",
    },
    body: bs(body),
    signal: AbortSignal.timeout(10_000),
  });
  return res.status;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: buildCorsHeaders(req) });
  if (req.method !== "POST") return jsonResponse(req, { error: "Method not allowed" }, 405);
  if (!(await isValidCronRequest(req))) {
    console.warn("push-notify: unauthorized call", {
      ip: req.headers.get("x-forwarded-for") ?? "unknown",
    });
    return jsonResponse(req, { error: "Unauthorized" }, 401);
  }

  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(now);
  const windowStart = reminderSince(now); // dohání výpadek plánovače, podruhé brání remind_push_sent_at
  const windowEnd = reminderUntil(now);

  const { data: remindTasks } = await supabase
    .from("tasks")
    .select("id, remind_at, title, workspace_id, created_by, assignee_user_id")
    .is("remind_push_sent_at", null)
    .gte("remind_at", windowStart)
    .lte("remind_at", windowEnd)
    .neq("status", "done")
    .neq("status", "deleted");

  const url = new URL(req.url);
  const hourly = url.searchParams.get("hourly") === "1";
  const isDailyRun = hourly || url.searchParams.get("daily") === "1";

  const directNotifs: DirectNotification[] = [];

  for (const task of remindTasks ?? []) {
    const targetUserId = task.assignee_user_id || task.created_by;
    if (!targetUserId) continue;
    directNotifs.push({
      taskId: task.id,
      remindAt: task.remind_at,
      userId: targetUserId,
      workspaceId: task.workspace_id,
      payload: {
        title: "📌 Připomínka",
        body: task.title,
        tag: `remind-${task.id}`,
        data: { url: `/?task=${task.id}` },
      },
    });
  }

  const dailyWsNotif = new Map<string, PushPayload>();
  if (isDailyRun) {
    const { data: dueTasks } = await supabase
      .from("tasks")
      .select("workspace_id")
      .eq("due_date", today)
      .neq("status", "done")
      .neq("status", "deleted");

    const dueCounts = new Map<string, number>();
    for (const t of dueTasks ?? []) {
      dueCounts.set(t.workspace_id, (dueCounts.get(t.workspace_id) ?? 0) + 1);
    }
    for (const [wsId, count] of dueCounts) {
      dailyWsNotif.set(wsId, {
        title: "📋 Zentero",
        body: count === 1 ? "1 úkol na dnes" : `${count} úkolů na dnes`,
        tag: "daily-digest",
      });
    }
  }

  // Fetch push preferences for all subscribers
  const allSubUserIds = [
    ...new Set([
      ...directNotifs.map((n) => n.userId),
      ...(await (async () => {
        const allWsIds = [...dailyWsNotif.keys()];
        if (!allWsIds.length) return [] as string[];
        const { data } = await supabase
          .from("push_subscriptions")
          .select("user_id")
          .in("workspace_id", allWsIds);
        return (data ?? []).map((r: { user_id: string }) => r.user_id);
      })()),
    ]),
  ];

  type Pref = { user_id: string; push_task_reminders: boolean; push_daily_digest: boolean; digest_hour?: number; digest_push_sent_on?: string | null };
  const { data: pushPrefs, error: prefsError } = allSubUserIds.length
    ? await supabase
        .from("notification_preferences")
        .select(hourly ? "user_id, push_task_reminders, push_daily_digest, digest_hour, digest_push_sent_on" : "user_id, push_task_reminders, push_daily_digest")
        .in("user_id", allSubUserIds)
    : { data: [], error: null };
  // Bez předvoleb by hodinový režim posílal souhrn opakovaně.
  if (prefsError) {
    console.error("push-notify: preferences query failed:", prefsError);
    return jsonResponse(req, { error: "Preferences unavailable" }, 500);
  }
  const pushPrefsMap = new Map(
    ((pushPrefs ?? []) as unknown as Pref[]).map((p) => [p.user_id, p])
  );

  let sent = 0;

  for (const notif of directNotifs) {
    const { data: subs } = await supabase
      .from("push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth")
      .eq("workspace_id", notif.workspaceId)
      .eq("user_id", notif.userId);

    let taskSent = false;
    for (const sub of subs ?? []) {
      // Check preference — default true if no record
      const pref = pushPrefsMap.get(sub.user_id);
      if (pref?.push_task_reminders === false) continue;
      const delivered = await deliver(supabase, [sub], () => `push:${sub.id}:${notif.taskId}:${notif.remindAt}`, async () => {
        const status = await sendPush(sub.endpoint, sub.p256dh, sub.auth, notif.payload);
        if (status === 410 || status === 404) {
          await supabase.from("push_subscriptions").delete().eq("id", sub.id);
        }
        return status >= 200 && status < 300;
      });
      if (delivered.length) {
        sent++;
        taskSent = true;
      }
    }
    if (taskSent) {
      const { error: markError } = await supabase.from("tasks")
        .update({ remind_push_sent_at: new Date().toISOString() })
        .eq("id", notif.taskId).eq("remind_at", notif.remindAt);
      if (markError) console.error("push mark failed", markError.code);
    }
  }

  const digestSentTo = new Set<string>();
  for (const [wsId, notifPayload] of dailyWsNotif) {
    const { data: subs } = await supabase
      .from("push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth")
      .eq("workspace_id", wsId);

    for (const sub of subs ?? []) {
      const pref = pushPrefsMap.get(sub.user_id);
      if (pref?.push_daily_digest === false) continue;
      if (hourly && !digestDue(pref, pref?.digest_push_sent_on, now)) continue;
      const delivered = await deliver(supabase, [sub], () => `digest-push:${wsId}:${sub.id}:${today}`, async () => {
        const status = await sendPush(sub.endpoint, sub.p256dh, sub.auth, notifPayload);
        if (status === 410 || status === 404) {
          await supabase.from("push_subscriptions").delete().eq("id", sub.id);
        }
        return status >= 200 && status < 300;
      });
      if (delivered.length) {
        sent++;
        digestSentTo.add(sub.user_id);
      }
    }
  }

  if (hourly && digestSentTo.size) {
    const { error: markError } = await supabase
      .from("notification_preferences")
      .upsert([...digestSentTo].map((user_id) => ({ user_id, digest_push_sent_on: today })), { onConflict: "user_id" });
    if (markError) console.error("push-notify: digest mark failed:", markError);
  }

  return jsonResponse(req, { sent, direct: directNotifs.length, workspaces: dailyWsNotif.size });
});
