import {
  cloneElement, createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import * as Menu from "@radix-ui/react-select";
import * as Modal from "@radix-ui/react-dialog";
import { Check, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { PortalHost, WindowPages, useWindowHost } from "./DesignRoot.jsx";
import { ChoiceList } from "./Choices.jsx";
import { windowIcons } from "./windowIcons.js";
import { useSheetDrag } from "./sheetDrag.js";
import Button from "../components/ui/Button.jsx";

// Patička právě zobrazené stránky okna, viz WindowActions.
const WindowFoot = createContext(null);

export function IconButton({ label, icon, ...props }) {
  const Icon = icon;
  return (
    <Button
      variant="ghost"
      title={label}
      aria-label={label}
      className="zt-icon"
      {...props}
    >
      <Icon aria-hidden="true" />
    </Button>
  );
}

export const FieldLabel = createContext("");
// One controlled input per field. Preserve any description supplied by the caller.
export function Field({ label, hint, error, children }) {
  const autoId = useId();
  const id = children.props.id || autoId;
  const description = [
    children.props["aria-describedby"],
    hint && id + "-hint",
    error && id + "-error",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="zt-field">
      <label htmlFor={id}>{label}</label>
      <FieldLabel.Provider value={typeof label === "string" ? label : ""}>{cloneElement(children, {
        id,
        "aria-invalid": error ? true : children.props["aria-invalid"],
        "aria-describedby": description || undefined,
      })}</FieldLabel.Provider>
      {hint && <small id={id + "-hint"}>{hint}</small>}
      {error && (
        <small id={id + "-error"} role="alert">
          {error}
        </small>
      )}
    </div>
  );
}

export function Switch({ checked, onChange, children, ...props }) {
  return (
    <button
      type="button"
      className="zt-switch"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      {...props}
    >
      {children}
      <span aria-hidden="true" />
    </button>
  );
}

export function SegmentedControl({
  label,
  options,
  value,
  onChange,
  disabled = false,
}) {
  const name = useId();
  return (
    <div className="zt-segments" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.value}>
          <input
            type="radio"
            name={name}
            checked={value === o.value}
            value={o.value}
            onChange={() => onChange(o.value)}
            disabled={disabled || o.disabled}
          />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}

const phoneQuery = "(max-width: 767px)";
export const watchPhone = (listener) => {
  const media = window.matchMedia?.(phoneQuery);
  media?.addEventListener?.("change", listener);
  return () => media?.removeEventListener?.("change", listener);
};
export const isPhone = () => window.matchMedia?.(phoneQuery)?.matches ?? false;

// Výběr v okně se na telefonu otevře ve stejném okně, jinde jako rozbalovací nabídka.
export function Select(props) {
  const phone = useSyncExternalStore(watchPhone, isPhone, () => false);
  const inWindow = useContext(WindowPages);
  return inWindow && phone ? <WindowSelect {...props} /> : <MenuSelect {...props} />;
}

function OptionLabel({ option: o }) {
  if (!o) return null;
  if (!o.icon && !o.dot) return o.label;
  return (
    <span className="zt-option-content">
      {o.icon ? (
        <span className="zt-option-icon" style={o.color ? { color: o.color } : undefined} aria-hidden="true">{o.icon}</span>
      ) : (
        <span className="zt-option-dot" style={{ background: o.dot }} aria-hidden="true" />
      )}
      <span className="zt-option-label">{o.label}</span>
    </span>
  );
}

function WindowSelect({ value, onChange, options, placeholder, name, disabled, required, ...props }) {
  const [open, setOpen] = useState(false);
  const label = useContext(FieldLabel) || props["aria-label"] || "Výběr";
  const current = options.find((o) => o.value === value);
  return (
    <>
      <button type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-required={required || undefined}
        disabled={disabled} {...props} className="zt-trigger" onClick={() => setOpen(true)}>
        <span data-placeholder={current ? undefined : ""}>{current ? <OptionLabel option={current} /> : placeholder}</span>
        <ChevronRight aria-hidden="true" />
      </button>
      {name && <input type="hidden" name={name} value={value ?? ""} />}
      <Dialog open={open} title={label} onClose={() => setOpen(false)}>
        <ChoiceList label={label} options={options} value={value} search={options.length > 8 ? "Hledat" : undefined}
          onChange={(v) => { setOpen(false); if (v !== value) onChange(v); }} />
      </Dialog>
    </>
  );
}

function MenuSelect({
  value,
  onChange,
  options,
  placeholder,
  name,
  disabled,
  required,
  ...props
}) {
  const pageHost = useContext(PortalHost);
  const inWindow = useContext(WindowPages);
  const windowHost = useWindowHost(Boolean(inWindow));
  const host = inWindow ? windowHost : pageHost;
  return (
    <Menu.Root
      value={value}
      onValueChange={onChange}
      name={name}
      required={required}
      disabled={disabled}
    >
      <Menu.Trigger className="zt-trigger" {...props}>
        <Menu.Value placeholder={placeholder} />
        <Menu.Icon asChild>
          <ChevronDown />
        </Menu.Icon>
      </Menu.Trigger>
      {host && (
        <Menu.Portal container={host}>
          <Menu.Content
            position="popper"
            sideOffset={6}
            collisionPadding={12}
            className="zt-options"
          >
            <Menu.Viewport>
              {options.map((o) => (
                <Menu.Item
                  className="zt-option"
                  key={o.value}
                  value={o.value}
                  disabled={o.disabled}
                >
                  <Menu.ItemText>
                    <OptionLabel option={o} />
                  </Menu.ItemText>
                  <Menu.ItemIndicator>
                    <Check />
                  </Menu.ItemIndicator>
                </Menu.Item>
              ))}
            </Menu.Viewport>
          </Menu.Content>
        </Menu.Portal>
      )}
    </Menu.Root>
  );
}

/**
 * Tlačítka formuláře do pevné patičky okna. Když je potomek <form>, odeslání zařídí atribut form.
 */
export function WindowActions({ children }) {
  const foot = useContext(WindowFoot);
  return foot && createPortal(children, foot);
}

function WindowHeading({ title, titleId, subtitle, icon, onBack, heading, action }) {
  const Icon = icon || windowIcons[title];
  const Title = heading;
  return (
    <div className="zt-heading">
      {onBack ? (
        <button type="button" className="zt-tile zt-back" aria-label="Zpět" onClick={onBack}>
          <ChevronLeft aria-hidden="true" />
        </button>
      ) : (
        Icon && <span className="zt-tile" aria-hidden="true"><Icon /></span>
      )}
      <div className="zt-titles">
        <Title id={titleId}>{title}</Title>
        {subtitle && <span className="zt-title-context" title={subtitle}>{subtitle}</span>}
      </div>
      {action}
      <Modal.Close asChild>
        <button type="button" className="zt-close" aria-label="Zavřít" title="Zavřít"><X aria-hidden="true" /></button>
      </Modal.Close>
    </div>
  );
}

/**
 * Jediné okno aplikace. Vzhled má celý v windows.css, piktogram podle názvu ve windowIcons.js.
 * Dialog uvnitř Dialogu neotevře další vrstvu: ukáže se jako stránka téhož okna se šipkou zpět.
 */
export function Dialog(props) {
  const pages = useContext(WindowPages);
  if (!pages) return <Window {...props} />;
  return props.open ? <WindowPage {...props} pages={pages} /> : null;
}

function WindowPage({ onClose, title, subtitle, description, icon, className = "", children, footer, initialFocus, action, pages }) {
  const id = useId();
  const node = useRef(null);
  const latest = useRef(onClose);
  useEffect(() => { latest.current = onClose; });
  const { add, slot } = pages;
  const shown = Boolean(slot) && pages.top === id;
  const focused = useRef(false);
  const [foot, setFoot] = useState(null);
  useLayoutEffect(() => {
    const opener = document.activeElement;
    const remove = add({ id, close: () => latest.current() });
    return () => {
      remove();
      // Otvírací prvek je do překreslení skrytý, proto fokus vracíme až potom.
      setTimeout(() => { if (opener?.isConnected && document.activeElement === document.body) opener.focus({ preventScroll: true }); });
    };
  }, [add, id]);
  useEffect(() => {
    // Skrytá stránka fokus nepřijme, proto čekáme, až bude navrchu. Poprvé stačí, návrat řeší úklid výše.
    if (!shown || focused.current) return;
    focused.current = true;
    const choice = node.current?.querySelector("[role=option][aria-selected=true]") || node.current?.querySelector("[role=option]");
    // Výběr začíná na zvolené možnosti, aby fungovaly šipky a byla vidět i v dlouhém seznamu.
    if (choice && !initialFocus) choice.focus();
    else (initialFocus?.current || node.current)?.focus({ preventScroll: true });
  }, [shown, initialFocus]);
  return slot && createPortal(
    <section className={`zt-page ${className}`} hidden={!shown} ref={node} tabIndex={-1} aria-labelledby={id}>
      <WindowHeading title={title} titleId={id} subtitle={subtitle} icon={icon} onBack={onClose} heading="h2" action={action} />
      <div className="zt-body">
        {description && <p>{description}</p>}
        <WindowFoot.Provider value={foot}>{children}</WindowFoot.Provider>
      </div>
      {footer ? <div className="zt-actions">{footer}</div> : <div className="zt-actions" ref={setFoot} />}
    </section>,
    slot,
  );
}

// Klávesnice na iPhonu okno překryje; posuneme ho nad ni.
function useKeyboardInset(node) {
  useEffect(() => {
    const view = window.visualViewport;
    if (!node || !view) return undefined;
    const update = () => {
      const hidden = Math.max(0, window.innerHeight - view.height - view.offsetTop);
      node.style.setProperty("--zw-keyboard", `${hidden > 80 && view.scale === 1 ? Math.round(hidden) : 0}px`);
    };
    update();
    view.addEventListener("resize", update);
    view.addEventListener("scroll", update);
    return () => {
      view.removeEventListener("resize", update);
      view.removeEventListener("scroll", update);
    };
  }, [node]);
}

function Window({
  open,
  onClose,
  title,
  subtitle,
  description,
  icon,
  onBack,
  className = "",
  children,
  footer,
  initialFocus,
  returnFocus,
  action, // tlačítko v hlavičce vedle zavření
}) {
  const host = useWindowHost(open);
  const previous = useRef(null);
  const titleId = useId();
  const body = useRef(null);
  const scroll = useRef(0);
  const [content, setContent] = useState(null);
  const [foot, setFoot] = useState(null);
  const [slot, setSlot] = useState(null);
  const [stack, setStack] = useState([]);
  useKeyboardInset(content);
  useSheetDrag(content, useSyncExternalStore(watchPhone, isPhone, () => false), onClose);
  const add = useCallback((page) => {
    if (body.current && !body.current.closest("[hidden]")) scroll.current = body.current.scrollTop;
    setStack((list) => [...list, page]);
    return () => setStack((list) => list.filter((p) => p !== page));
  }, []);
  const top = stack.at(-1);
  const covered = Boolean(top);
  useLayoutEffect(() => {
    if (!covered && body.current) body.current.scrollTop = scroll.current;
  }, [covered]);
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [title]);
  const pages = useMemo(() => ({ slot, add, top: top?.id }), [slot, add, top?.id]);
  const back = top ? top.close : onBack;
  return (
    <Modal.Root
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      {host && (
        <Modal.Portal container={host}>
          <Modal.Overlay className="zt-overlay" />
          <Modal.Content
            ref={setContent}
            className={className ? `zt-dialog ${className}` : "zt-dialog"}
            aria-labelledby={top?.id || titleId}
            {...(!description ? { "aria-describedby": undefined } : {})}
            onEscapeKeyDown={(e) => {
              if (!back) return;
              e.preventDefault();
              back();
            }}
            onInteractOutside={(e) => {
              if (!top) return;
              e.preventDefault();
              top.close();
            }}
            onOpenAutoFocus={(e) => {
              previous.current = document.activeElement;
              if (initialFocus?.current) {
                e.preventDefault();
                initialFocus.current.focus();
              } else if (isPhone()) {
                // Na telefonu nezvýrazníme křížek ani neotevřeme klávesnici.
                e.preventDefault();
                content?.focus({ preventScroll: true });
              }
            }}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              const node = returnFocus?.current || previous.current;
              if (node?.isConnected) node.focus({ preventScroll: true });
            }}
          >
            <WindowPages.Provider value={pages}>
              <div className="zt-page" hidden={covered}>
                <WindowHeading title={title} titleId={titleId} subtitle={subtitle} icon={icon} onBack={onBack} heading={Modal.Title} action={action} />
                <div className="zt-body" ref={body}>
                  {description && (
                    <Modal.Description>{description}</Modal.Description>
                  )}
                  <WindowFoot.Provider value={foot}>{children}</WindowFoot.Provider>
                </div>
                {footer ? <div className="zt-actions">{footer}</div> : <div className="zt-actions" ref={setFoot} />}
              </div>
            </WindowPages.Provider>
            <div className="zt-pages" ref={setSlot} />
          </Modal.Content>
        </Modal.Portal>
      )}
    </Modal.Root>
  );
}
