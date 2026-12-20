import React from "react";
import Icon from "../Icon.jsx";
import { STATUSES } from "../../constants.js";
import { allowed } from "../../context/workspacePreferences.js";

export default function TaskEmailSection({
  task,
  canEditContent,
  space,
  emailOpen,
  setEmailOpen,
  emailText,
  setEmailText,
  emailLoading,
  emailResult,
  setEmailResult,
  onAnalyzeEmail,
  onApplyEmailResult,
}) {
  return (
    <div className="detail-sect">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: emailOpen ? 10 : 0 }}>
        <div className="detail-h" style={{ marginBottom: 0 }}>Zpracovat e-mail / komunikaci (AI)</div>
        <button
          type="button"
          className={`btn ${emailOpen ? "primary" : ""}`}
          disabled={!emailOpen && !allowed(space, "mail", task.projectId)}
          title={allowed(space, "mail", task.projectId) ? undefined : "Vypnuto v předvolbách prostoru"}
          onClick={() => setEmailOpen((v) => !v)}
          style={{ fontSize: 12 }}
        >
          <Icon name="sparkles" size={12} color="currentColor" /> {emailOpen ? "Skrýt" : "Vložit e-mail"}
        </button>
      </div>

      {emailOpen && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <textarea
            className="detail-input"
            rows={4}
            value={emailText}
            onChange={(e) => setEmailText(e.target.value)}
            placeholder="Vlož text e-mailu nebo vlákna zpráv… AI vyzobe aktuální stav, lidi, podúkoly, termín a doporučí další krok."
            style={{ resize: "vertical", minHeight: 88 }}
          />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn primary"
              onClick={onAnalyzeEmail}
              disabled={!canEditContent || !emailText.trim() || emailLoading || !allowed(space, "mail", task.projectId)}
              style={{ fontSize: 12 }}
            >
              {emailLoading ? "Analyzuji e-mail…" : "Analyzovat e-mail pomocí AI"}
            </button>
          </div>

          {emailResult && (
            <div style={{ padding: "10px 12px", borderRadius: 12, background: "var(--bg-2)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 8, fontSize: 12.5 }}>
              {emailResult.summary && (
                <div><strong>Aktuální stav:</strong> {emailResult.summary}</div>
              )}
              {emailResult.recommendation && (
                <div><strong>Doporučení:</strong> {emailResult.recommendation}</div>
              )}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {emailResult.recommendedStatus && (
                  <span style={{ padding: "2px 8px", borderRadius: 999, background: "var(--surface)", border: "1px solid var(--border)" }}>
                    Stav: {STATUSES[emailResult.recommendedStatus]?.label || emailResult.recommendedStatus}
                  </span>
                )}
                {emailResult.waitingFor && (
                  <span style={{ padding: "2px 8px", borderRadius: 999, background: "rgba(245, 158, 11, 0.14)", color: "#d97706", fontWeight: 600 }}>
                    ⏳ {emailResult.waitingFor}
                  </span>
                )}
                {emailResult.dueDate && (
                  <span style={{ padding: "2px 8px", borderRadius: 999, background: "var(--surface)", border: "1px solid var(--border)" }}>
                    Termín: {emailResult.dueDate}
                  </span>
                )}
                {Array.isArray(emailResult.people) && emailResult.people.map((p) => (
                  <span key={p} style={{ padding: "2px 8px", borderRadius: 999, background: "var(--surface)", border: "1px solid var(--border)" }}>
                    👥 {p}
                  </span>
                ))}
              </div>
              {Array.isArray(emailResult.subtasks) && emailResult.subtasks.length > 0 && (
                <div>
                  <strong>Navržené podúkoly:</strong>
                  <ul style={{ margin: "4px 0 0 18px", padding: 0 }}>
                    {emailResult.subtasks.map((sub, idx) => (
                      <li key={idx}>{sub}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setEmailResult(null)} style={{ fontSize: 12 }}>Zahodit</button>
                <button type="button" className="btn primary" disabled={!canEditContent} onClick={onApplyEmailResult} style={{ fontSize: 12 }}>
                  Použít do úkolu
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
