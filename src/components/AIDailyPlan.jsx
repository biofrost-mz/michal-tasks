import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from './Toast.jsx'
import { invokeAiFunction } from '../services/aiService.js'
import { renderMarkdown, sanitizeHtml, startOfToday } from '../utils.js'
import { formatDateKey } from '../locale.js'
import { getAiErrorMessage } from '../utils/aiErrors.js'
import {
  applyDailyPlanTopTasks,
  DAILY_PLAN_NO_DUE_DATE_NOTE,
  resolveDailyPlanTasks,
} from '../services/dailyPlanService.js'
import { Check, ChevronDown, Copy, RefreshCw, Sparkles, Star } from 'lucide-react'
import './states/states.css'
import './dailyplan/dailyplan.css'

/* ─────────────────────────────────────────────
   Cache helpers — plan se ukládá per user+datum
───────────────────────────────────────────── */
function getCacheKey(userId, workspaceId) {
  return `ai-plan:${userId}:${workspaceId}:${formatDateKey(startOfToday())}`;
}

function loadCachedPlan(userId, workspaceId) {
  try {
    const raw = localStorage.getItem(getCacheKey(userId, workspaceId));
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function savePlanToCache(userId, workspaceId, plan, generatedAt, activeModel) {
  try {
    localStorage.setItem(getCacheKey(userId, workspaceId), JSON.stringify({ plan, generatedAt, activeModel }));
  } catch { /* ignore storage errors */ }
}

function getDailyPlanError(error, data = {}) {
  const info = getAiErrorMessage(error, data);
  return {
    ...info,
    message: info.type === "model_overloaded"
      ? "AI model je momentálně přetížený. Zkus plán vygenerovat znovu za chvíli. Pokud máš cache, zůstane zobrazený poslední vygenerovaný plán."
      : info.message,
  };
}

/* ─────────────────────────────────────────────
   Skeleton loader — pulsující řádky
───────────────────────────────────────────── */
function PlanSkeleton() {
  return (
    <div className="adp-skeleton" aria-hidden="true">
      {["70%", "90%", "60%", "85%", "75%", "50%"].map((w, i) => <span key={i} className="skeleton" style={{ width: w }} />)}
    </div>
  );
}

const EMPTY_PLAN_STATE = {
  scopeKey: null,
  plan: null,
  generatedAt: null,
  activeModel: "Gemini 2.5 Pro",
  error: null,
};

/* ─────────────────────────────────────────────
   AIDailyPlan
───────────────────────────────────────────── */
export default function AIDailyPlan() {
  const { userId, activeWorkspaceId, tasks, setTaskDetail, updateTask, canEditContent } = useApp();
  const toast = useToast();

  const scopeKey = userId && activeWorkspaceId ? `${userId}:${activeWorkspaceId}` : null;

  const [planState, setPlanState] = useState(EMPTY_PLAN_STATE);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const [applyingTop, setApplyingTop] = useState(false);

  const mountedRef = useRef(true);
  const scopeTokenRef = useRef(0);
  const requestTokenRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      scopeTokenRef.current += 1;
      requestTokenRef.current += 1;
    };
  }, []);

  const isScopeSynced = Boolean(scopeKey) && planState.scopeKey === scopeKey;
  const plan = isScopeSynced ? planState.plan : null;
  const generatedAt = isScopeSynced ? planState.generatedAt : null;
  const activeModel = isScopeSynced ? planState.activeModel : "Gemini 2.5 Pro";
  const error = isScopeSynced ? planState.error : null;

  const handleCopy = useCallback((e) => {
    e.stopPropagation();
    if (!plan) return;
    navigator.clipboard.writeText(plan).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [plan]);

  const activeTasks = useMemo(
    () => tasks.filter((x) =>
      x.status !== "done"
      && x.status !== "deleted"
      && (!activeWorkspaceId || x.workspaceId === activeWorkspaceId)
    ),
    [tasks, activeWorkspaceId],
  );

  const {
    mentionedTasks,
    topCandidates,
    targetsToStar,
    ambiguousTitles,
  } = useMemo(
    () => resolveDailyPlanTasks(plan, tasks, activeWorkspaceId),
    [plan, tasks, activeWorkspaceId],
  );

  const targetIdSet = useMemo(
    () => new Set(targetsToStar.map((t) => t.id)),
    [targetsToStar],
  );

  const handleApplyTop3 = useCallback(async () => {
    if (!isScopeSynced || applyingTop || !canEditContent || targetsToStar.length === 0) return;
    const applyScopeToken = scopeTokenRef.current;
    const targetWorkspaceId = activeWorkspaceId;
    const isStillActive = () =>
      mountedRef.current && scopeTokenRef.current === applyScopeToken;

    setApplyingTop(true);
    try {
      await applyDailyPlanTopTasks({
        targetsToStar,
        tasks,
        activeWorkspaceId: targetWorkspaceId,
        canEditContent,
        updateTask,
        isStillActive,
        toast,
      });
    } finally {
      if (isStillActive()) {
        setApplyingTop(false);
      }
    }
  }, [isScopeSynced, applyingTop, canEditContent, targetsToStar, tasks, activeWorkspaceId, updateTask, toast]);

  // Načti cache nebo vyčisti stav při změně uživatele / workspace
  useEffect(() => {
    scopeTokenRef.current += 1;
    requestTokenRef.current += 1;
    setLoading(false);
    setCopied(false);
    setApplyingTop(false);

    if (!userId || !activeWorkspaceId) {
      setPlanState(EMPTY_PLAN_STATE);
      return;
    }

    const nextScopeKey = `${userId}:${activeWorkspaceId}`;
    const cached = loadCachedPlan(userId, activeWorkspaceId);
    if (cached && cached.plan) {
      const model = cached.activeModel || "Gemini 2.5 Pro";
      setPlanState({
        scopeKey: nextScopeKey,
        plan: cached.plan,
        generatedAt: cached.generatedAt ?? null,
        activeModel: model,
        error: null,
      });
      if (cached.activeModel) {
        window.dispatchEvent(new CustomEvent("zentero:daily_plan_updated", {
          detail: { activeModel: cached.activeModel, workspaceId: activeWorkspaceId },
        }));
      }
    } else {
      setPlanState({
        ...EMPTY_PLAN_STATE,
        scopeKey: nextScopeKey,
      });
    }
  }, [userId, activeWorkspaceId]);

  const generate = useCallback(async () => {
    if (!userId || !activeWorkspaceId) return;
    const reqScopeKey = `${userId}:${activeWorkspaceId}`;
    const reqUserId = userId;
    const reqWorkspaceId = activeWorkspaceId;
    const reqScopeToken = scopeTokenRef.current;
    const reqToken = ++requestTokenRef.current;
    const isCurrent = () =>
      mountedRef.current
      && scopeTokenRef.current === reqScopeToken
      && requestTokenRef.current === reqToken;

    setLoading(true);
    setPlanState((prev) => ({
      ...(prev.scopeKey === reqScopeKey ? prev : EMPTY_PLAN_STATE),
      scopeKey: reqScopeKey,
      error: null,
    }));

    try {
      const { data, error: fnErr } = await invokeAiFunction("ai-daily-plan", {
        body: { workspaceId: reqWorkspaceId },
      });
      if (!isCurrent()) return;

      if (fnErr) {
        setPlanState((prev) => ({ ...prev, scopeKey: reqScopeKey, error: getDailyPlanError(fnErr, data) }));
        return;
      }

      if (data?.error) {
        setPlanState((prev) => ({ ...prev, scopeKey: reqScopeKey, error: getDailyPlanError(new Error(data.error), data) }));
        return;
      }

      if (!data?.plan) {
        setPlanState((prev) => ({
          ...prev,
          scopeKey: reqScopeKey,
          error: getDailyPlanError(new Error("AI služba nevrátila denní plán."), data),
        }));
        return;
      }

      const model = data.meta?.model || "Gemini 2.5 Pro";
      setPlanState({
        scopeKey: reqScopeKey,
        plan: data.plan,
        generatedAt: data.generatedAt ?? null,
        activeModel: model,
        error: null,
      });
      savePlanToCache(reqUserId, reqWorkspaceId, data.plan, data.generatedAt, model);
      window.dispatchEvent(new CustomEvent("zentero:daily_plan_updated", {
        detail: { activeModel: model, workspaceId: reqWorkspaceId },
      }));
    } catch (e) {
      if (!isCurrent()) return;
      setPlanState((prev) => ({ ...prev, scopeKey: reqScopeKey, error: getDailyPlanError(e) }));
    } finally {
      if (isCurrent()) {
        setLoading(false);
      }
    }
  }, [userId, activeWorkspaceId]);

  const timeLabel = generatedAt
    ? new Date(generatedAt).toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <section className="adp" data-open={open || undefined}>
      <div className="adp-head">
        <button type="button" className="adp-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span className="adp-mark" aria-hidden="true"><Sparkles size={16} strokeWidth={1.75} /></span>
          <span className="adp-titles">
            <strong>AI plán dne</strong>
            <small>{loading ? "Přemýšlím…" : plan ? `Vytvořeno v ${timeLabel} · ${activeModel}` : "Co dnes udělat jako první?"}</small>
          </span>
          <ChevronDown className="adp-chevron" size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
        {plan && !loading && (
          <div className="adp-tools">
            <button type="button" className="adp-tool" onClick={handleCopy} title="Kopírovat plán jako Markdown" data-done={copied || undefined}>
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copied ? "Zkopírováno" : "Kopírovat"}</span>
            </button>
            <button type="button" className="adp-tool" onClick={(e) => { e.stopPropagation(); generate(); }} title="Vytvořit plán znovu">
              <RefreshCw size={14} aria-hidden="true" />
              <span>Obnovit</span>
            </button>
          </div>
        )}
      </div>

      {open && (
        <div className="adp-body">
          {error && !loading && (
            <div className="adp-error" data-severity={error.severity === "warning" ? "warning" : "error"} role="alert">
              <strong>{error.title || "Chyba AI"}</strong>
              <p>{error.message}</p>
              {error.raw && (
                <details>
                  <summary>Technický detail</summary>
                  <pre>{error.raw}</pre>
                </details>
              )}
            </div>
          )}

          {loading && <PlanSkeleton />}

          {plan && !loading && (
            <>
              <div className="adp-plan" dangerouslySetInnerHTML={{ __html: sanitizeHtml(renderMarkdown(plan)) }} />
              {(mentionedTasks.length > 0 || ambiguousTitles.length > 0) && (
                <div className="adp-mentioned">
                  <div className="adp-mentioned-head">
                    <span>Úkoly zmíněné v plánu</span>
                    {topCandidates.length > 0 && (
                      <button
                        type="button"
                        className="adp-btn"
                        data-primary={targetsToStar.length > 0 || undefined}
                        onClick={handleApplyTop3}
                        disabled={!canEditContent || applyingTop || targetsToStar.length === 0}
                      >
                        <Star size={14} aria-hidden="true" />
                        {applyingTop
                          ? "Ukládám…"
                          : targetsToStar.length > 0
                          ? `Přidat ${targetsToStar.length} mezi Top úkoly`
                          : "Všechny navržené úkoly už jsou mezi Top úkoly"}
                      </button>
                    )}
                  </div>
                  {mentionedTasks.length > 0 && (
                    <div className="adp-chips">
                      {mentionedTasks.map((t) => {
                        const willAddTop = targetIdSet.has(t.id);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            className="adp-chip"
                            onClick={() => setTaskDetail(t.id)}
                            title={willAddTop ? "Otevřít detail úkolu (bude přidán mezi Top úkoly)" : "Otevřít detail úkolu"}
                          >
                            {t.starred && <Star size={13} className="adp-star" aria-label="Top úkol" />}
                            <span>{t.title}</span>
                            {willAddTop && <em>+ Top</em>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <p className="adp-note">
                    {DAILY_PLAN_NO_DUE_DATE_NOTE}
                    {ambiguousTitles.length > 0 && (
                      <> Nejednoznačné názvy nebyly automaticky vybrány ({ambiguousTitles.join(", ")}).</>
                    )}
                  </p>
                </div>
              )}
            </>
          )}

          {!plan && !loading && !error && (
            <div className="adp-empty">
              <p>
                {activeTasks.length > 0
                  ? `Máš ${activeTasks.length} aktivních úkolů. AI je projde a navrhne, na co se soustředit.`
                  : "Nemáš žádné aktivní úkoly. Nejdřív nějaké přidej."}
              </p>
              <button type="button" className="adp-btn" data-primary onClick={generate} disabled={activeTasks.length === 0}>
                <Sparkles size={15} aria-hidden="true" />
                Vygenerovat denní plán
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
