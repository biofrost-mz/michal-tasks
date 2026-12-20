import React from "react";
import { Copy, Loader2, Send, Sparkles } from "lucide-react";

/**
 * In-drawer Follow-up sheet matching zentero-ukoly preview:
 * Tykání / Vykání segmented switch, subject+body preview card,
 * full-width green Kopírovat zprávu pill, centered Zaznamenat odeslání.
 */
export default function FollowupSheetBody({
  canEditContent,
  followupTone,
  setFollowupTone,
  followupLoading,
  followupDraft,
  recordingFollowup,
  onGenerateFollowup,
  onCopyFollowup,
  onRecordFollowupSent,
}) {
  return (
    <div className="td-followup-sheet">
      <p className="td-followup-sub">
        <Sparkles size={15} aria-hidden="true" />
        <span>AI návrh · zpráva se neodešle</span>
      </p>

      <div className="td-seg" role="tablist" aria-label="Tón zprávy">
        <button
          type="button"
          role="tab"
          aria-selected={followupTone !== "formal"}
          className={followupTone !== "formal" ? "active" : ""}
          onClick={() => setFollowupTone("friendly")}
        >
          Tykání
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={followupTone === "formal"}
          className={followupTone === "formal" ? "active" : ""}
          onClick={() => setFollowupTone("formal")}
        >
          Vykání
        </button>
      </div>

      {followupDraft ? (
        <>
          <div className="td-followup-card">
            <div className="td-followup-subject">
              <small>Předmět</small>
              <strong>{followupDraft.subject || "(bez předmětu)"}</strong>
            </div>
            <div className="td-followup-body">{followupDraft.body}</div>
          </div>

          <button
            type="button"
            className="td-primary-pill td-followup-copy"
            onClick={onCopyFollowup}
          >
            <Copy size={16} aria-hidden="true" />
            Kopírovat zprávu
          </button>

          {canEditContent && (
            <button
              type="button"
              className="td-followup-record"
              disabled={recordingFollowup}
              onClick={onRecordFollowupSent}
            >
              <Send size={15} aria-hidden="true" />
              {recordingFollowup ? "Zapisuji…" : "Zaznamenat odeslání"}
            </button>
          )}

          {canEditContent && (
            <button
              type="button"
              className="td-followup-regen"
              disabled={followupLoading}
              onClick={onGenerateFollowup}
            >
              {followupLoading ? <><Loader2 size={14} className="td-spin" /> Generuji…</> : "Vygenerovat jinou verzi"}
            </button>
          )}
        </>
      ) : (
        <div className="td-followup-empty">
          <p className="td-sheet-helper">
            Vygenerujte krátký návrh zprávy podle vybraného tónu.
          </p>
          {canEditContent && (
            <button
              type="button"
              className="td-primary-pill td-followup-copy"
              disabled={followupLoading}
              onClick={onGenerateFollowup}
            >
              {followupLoading ? (
                <><Loader2 size={16} className="td-spin" /> Připravuji návrh…</>
              ) : (
                <><Sparkles size={16} aria-hidden="true" /> Napsat follow-up</>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
