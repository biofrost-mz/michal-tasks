import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { CircleCheck, Info, TriangleAlert, CircleAlert, X } from "lucide-react";
import { noToast, ToastCtx } from "../components/Toast.jsx";
import { ConfirmCtx } from "../components/Confirm.jsx";
import Button from "../components/ui/Button.jsx";
import { Dialog, IconButton } from "./Controls.jsx";

const marks = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  error: CircleAlert,
};

export function Notice({ type = "info", title, children, action }) {
  const Mark = marks[type] || Info;
  return (
    <div className="zt-notice" data-tone={type}>
      <Mark aria-hidden="true" />
      <div role={type === "error" ? "alert" : "status"}>
        <strong>{title}</strong>
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  );
}

function Toast({ item, remove, paused, manual }) {
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState(false);
  const { action, title, type, description, id } = item;
  useEffect(() => {
    if (
      paused ||
      hover ||
      focused ||
      manual ||
      running ||
      failed ||
      type === "error" ||
      item.persistent
    )
      return;
    const timeout = setTimeout(() => remove(id), action ? 9000 : 5200);
    return () => clearTimeout(timeout);
  }, [
    action,
    failed,
    focused,
    hover,
    id,
    item.persistent,
    manual,
    paused,
    remove,
    running,
    type,
  ]);
  async function apply() {
    if (running) return;
    setRunning(true);
    try {
      await action.run();
      remove(id);
    } catch {
      setFailed(true);
      setRunning(false);
    }
  }
  return (
    <div
      className="zt-toast"
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setHover(true);
      }}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
    >
      <Notice
        title={failed ? "Akci se nepodařilo dokončit" : title}
        type={failed ? "error" : type}
        action={
          <div className="zt-toast-actions">
            {action && !failed && (
              <Button variant="secondary" loading={running} onClick={apply}>
                {action.label}
              </Button>
            )}
            <IconButton
              label="Skrýt zprávu"
              icon={X}
              onClick={() => remove(id)}
            />
          </div>
        }
      >
        {failed ? "Zkontroluj aktuální stav položky." : description}
      </Notice>
    </div>
  );
}

// Scope the queue to one workspace (key the provider by workspace ID on integration).
// An action is supplied only when the caller can reverse the exact mutation safely.
// V aplikaci už hlášky a potvrzení obstarává vnější vrstva, ať vypadají všude stejně.
export function FeedbackProvider(props) {
  const toast = useContext(ToastCtx),
    confirm = useContext(ConfirmCtx);
  const shared = toast !== noToast && !!confirm;
  return shared && !props.manual ? props.children : <OwnFeedback {...props} />;
}
function OwnFeedback({ children, manual = false }) {
  const [queue, setQueue] = useState([]);
  const [prompt, show] = useState(null);
  const pending = useRef(null),
    next = useRef(0),
    cancel = useRef(null);
  const notify = useCallback((message, type = "info") => {
    const value =
      typeof message === "string" ? { title: message, type } : message;
    const key =
      value.key ?? [value.type, value.title, value.description].join("|");
    const item = { ...value, id: ++next.current, key };
    setQueue((items) => {
      // An implicit text match must never merge different undo actions.
      if (value.action && !value.key) return [...items, item];
      const index = items.findIndex(
        (i) => i.key === key && (value.key || !i.action),
      );
      if (index === -1) return [...items, item];
      return items.map((i, n) => (n === index ? item : i));
    });
  }, []);
  const remove = useCallback(
    (id) => setQueue((items) => items.filter((i) => i.id !== id)),
    [],
  );
  const confirm = useCallback((message, options = {}) => {
    if (pending.current) return Promise.resolve(false);
    return new Promise((resolve) => {
      pending.current = resolve;
      show({ message, ...options });
    });
  }, []);
  function finish(value) {
    const resolve = pending.current;
    pending.current = null;
    show(null);
    resolve?.(value);
  }
  useEffect(
    () => () => {
      pending.current?.(false);
      pending.current = null;
    },
    [],
  );
  return (
    <ToastCtx.Provider value={notify}>
      <ConfirmCtx.Provider value={confirm}>
        {children}
        {queue[0] && (
          <Toast
            key={queue[0].id}
            item={queue[0]}
            remove={remove}
            manual={manual}
            paused={!!prompt}
          />
        )}
        {prompt && (
          <Dialog
            open
            title={prompt.title || "Potvrdit akci"}
            description={prompt.message}
            onClose={() => finish(false)}
            initialFocus={cancel}
            footer={
              <>
                <Button
                  variant="secondary"
                  ref={cancel}
                  onClick={() => finish(false)}
                >
                  {prompt.cancelLabel || "Zrušit"}
                </Button>
                <Button
                  variant={prompt.variant || "danger"}
                  style={
                    prompt.confirmColor
                      ? { background: prompt.confirmColor }
                      : undefined
                  }
                  onClick={() => finish(true)}
                >
                  {prompt.confirmLabel || "Smazat"}
                </Button>
              </>
            }
          />
        )}
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  );
}
