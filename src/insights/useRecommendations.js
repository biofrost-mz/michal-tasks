import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase.js";
import { saveUserPreference } from "../services/userPreferencesService.js";
import { mergeRows, results, patterns, DAY } from "./recommendations.js";

const changed = "zentero:recommendations";
const pending = new Map();
async function read(user, space, prefix) {
  const { data, error } = await supabase
    .from("user_preferences")
    .select("value,revision")
    .eq("user_id", user)
    .eq("workspace_id", space)
    .eq("key", prefix + ":" + space)
    .maybeSingle();
  if (error) throw error;
  return data;
}
async function commit(user, space, events) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await read(user, space, "feedback");
    if (
      events &&
      (await read(user, space, "assistant"))?.value?.learning?.enabled !== true
    )
      return;
    const rows = events ? mergeRows(current?.value?.rows, events) : [];
    if (events && JSON.stringify(current?.value?.rows) === JSON.stringify(rows))
      return;
    const saved = await saveUserPreference(
      user,
      { key: "feedback:" + space, workspaceId: space, value: { rows } },
      current?.revision,
    );
    if (saved) {
      window.dispatchEvent(
        new CustomEvent(changed, { detail: { user, space, rows } }),
      );
      return;
    }
  }
  throw Error("Konflikt při ukládání zpětné vazby.");
}
// Batch impressions from the same render and merge concurrent edits by revision.
function send(user, space, event) {
  const key = user + ":" + space;
  let job = pending.get(key);
  if (!job || !event) {
    job = { events: event ? [] : null };
    pending.set(key, job);
    job.promise = new Promise((resolve) => setTimeout(resolve, 80)).then(() => {
      if (pending.get(key) === job) pending.delete(key);
      return commit(user, space, job.events);
    });
  }
  if (event) job.events.push(event);
  return job.promise;
}

export function useRecommendations(app, enabled, events, source) {
  const { userId: user, activeWorkspaceId: space } = app;
  const active = !!(user && space && enabled && !app.demo);
  const [state, set] = useState(null);
  const [error, warn] = useState(false);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    let valid = true,
      seq = 0;
    function accept(rows) {
      set({ user, space, rows });
      warn(false);
      tick(Date.now());
    }
    function refresh() {
      if (document.hidden) return;
      const request = ++seq;
      read(user, space, "feedback")
        .then((r) => {
          if (valid && request === seq) accept(mergeRows(r?.value?.rows, []));
        })
        .catch(() => {
          if (valid && request === seq) warn(true);
        });
    }
    function receive({ detail: d }) {
      if (d.user === user && d.space === space) {
        seq++;
        accept(d.rows);
      }
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener(changed, receive);
    const timer = setInterval(() => tick(Date.now()), 60000);
    return () => {
      valid = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener(changed, receive);
    };
  }, [active, user, space]);
  const data =
    active && state?.user === user && state.space === space ? state.rows : null;
  const byId = useMemo(
    () =>
      new Map(
        app.tasks
          .filter((t) => t.workspaceId === space && t.status !== "deleted")
          .map((t) => [t.id, t]),
      ),
    [app.tasks, space],
  );
  // The Plan widget reads only 50 events. Fetch the rest if the observations
  // predate that page so older deferrals are not mistaken for silence.
  const oldest = data?.at(-1)?.at;
  const more =
    events?.length >= 50 &&
    oldest &&
    Date.parse(events.at(-1).occurred_at) > oldest;
  const [full, setFull] = useState(null);
  useEffect(() => {
    if (!more) return;
    let live = true;
    async function load() {
      const all = [];
      let cursor = null;
      while (live) {
        let q = supabase
          .from("work_plan_events")
          .select("id,occurred_at,field,item,old_value,new_value")
          .eq("workspace_id", space)
          .eq("user_id", user)
          .eq("field", "dates")
          .gte("occurred_at", new Date(oldest).toISOString())
          .order("id", { ascending: false })
          .limit(250);
        if (cursor !== null) q = q.lt("id", cursor);
        const { data: page, error } = await q;
        if (error) throw error;
        all.push(...page);
        if (page.length < 250) break;
        cursor = page.at(-1).id;
      }
      if (live) setFull({ events, oldest, all });
    }
    load().catch(() => {
      if (live) warn(true);
    });
    return () => {
      live = false;
    };
  }, [more, events, oldest, space, user]);
  const history = more
    ? full?.events === events && full.oldest === oldest
      ? full.all
      : null
    : events;
  const rows = useMemo(
    () =>
      data && history ? results(data, [...byId.values()], history, now) : [],
    [data, byId, history, now],
  );
  const profile = useMemo(
    () => (!error && data && history ? patterns(rows, now) : null),
    [error, data, history, rows, now],
  );
  const record = useCallback(
    (id, kind, action) => {
      const task = byId.get(id);
      if (!active || !task || !source) return;
      const at = Date.now();
      if (!action && data?.some((r) => r.id === id && at - r.at < DAY)) return;
      send(user, space, {
        id,
        kind,
        source,
        project: task.projectId,
        action,
        at,
      }).catch(() => warn(true));
    },
    [active, byId, source, user, space, data],
  );
  return {
    record: active ? record : null,
    rows,
    profile,
    error,
    loaded: !!data && !!history,
    clear: () => send(user, space, null).catch(() => warn(true)),
  };
}

// Intersection alone also fires under a modal. Check the actual hit target.
export function useImpressions(record) {
  const [element, root] = useState(null);
  useEffect(() => {
    if (!record || !element || typeof IntersectionObserver === "undefined")
      return;

    const visible = new Set(),
      since = new Map();
    let timer;
    function check() {
      const at = Date.now();
      for (const node of visible) {
        const box = node.getBoundingClientRect();
        const front =
          !document.hidden &&
          node.contains(
            document.elementFromPoint(
              box.x + box.width / 2,
              box.y + box.height / 2,
            ),
          );
        if (!front) {
          since.delete(node);
          continue;
        }
        const key = node.dataset.tip;
        const last = since.get(node);
        if (last?.key !== key) since.set(node, { key, at });
        else if (at - last.at >= 1000) {
          const [id, kind] = JSON.parse(key);
          record(id, kind);
          visible.delete(node);
          since.delete(node);
        }
      }
      if (!visible.size) {
        clearInterval(timer);
        timer = null;
      }
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.intersectionRatio >= 0.6) visible.add(e.target);
          else {
            visible.delete(e.target);
            since.delete(e.target);
          }
        }
        check();
        if (visible.size && !timer) timer = setInterval(check, 250);
      },
      { threshold: 0.6 },
    );
    const scan = () => {
      io.disconnect();
      visible.clear();
      since.clear();
      element.querySelectorAll("[data-tip]").forEach((n) => io.observe(n));
    };
    scan();
    const changes = new MutationObserver(scan);
    changes.observe(element, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-tip"],
    });
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      changes.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", check);
    };
  }, [record, element]);
  return root;
}
