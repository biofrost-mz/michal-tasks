import { Inbox, LoaderCircle, LockKeyhole, CloudOff } from "lucide-react";
import { Notice } from "./Feedback.jsx";
import Button from "../components/ui/Button.jsx";

export function LoadingState({ label = "Načítám…" }) {
  return (
    <div className="zt-loading" role="status">
      <LoaderCircle aria-hidden="true" />
      {label}
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="zt-empty">
      <Inbox aria-hidden="true" />
      <strong>{title}</strong>
      {children}
      {action}
    </div>
  );
}

export function SectionError({ message, retry }) {
  return (
    <Notice
      type="error"
      title="Načtení se nezdařilo"
      action={
        retry && (
          <Button variant="secondary" onClick={retry}>
            Zkusit znovu
          </Button>
        )
      }
    >
      {message}
    </Notice>
  );
}

export function AccessState({ offline = false }) {
  const Icon = offline ? CloudOff : LockKeyhole;
  return (
    <div className="zt-access" role="status">
      <Icon aria-hidden="true" />
      {offline
        ? "Jsi offline. Změny teď nelze odeslat."
        : "Pouze pro čtení. V tomto prostoru nemůžeš ukládat změny."}
    </div>
  );
}
