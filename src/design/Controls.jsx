import { cloneElement, useContext, useId, useRef } from "react";
import * as Menu from "@radix-ui/react-select";
import * as Modal from "@radix-ui/react-dialog";
import { Check, ChevronDown, X } from "lucide-react";
import { PortalHost } from "./DesignRoot.jsx";
import Button from "../components/ui/Button.jsx";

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
      {cloneElement(children, {
        id,
        "aria-invalid": error ? true : children.props["aria-invalid"],
        "aria-describedby": description || undefined,
      })}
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

export function Select({
  value,
  onChange,
  options,
  placeholder,
  name,
  disabled,
  required,
  ...props
}) {
  const host = useContext(PortalHost);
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
                    {o.icon || o.dot ? (
                      <span className="zt-option-content">
                        {o.icon ? (
                          <span
                            className="zt-option-icon"
                            style={o.color ? { color: o.color } : undefined}
                            aria-hidden="true"
                          >
                            {o.icon}
                          </span>
                        ) : (
                          <span
                            className="zt-option-dot"
                            style={{ background: o.dot }}
                            aria-hidden="true"
                          />
                        )}
                        <span className="zt-option-label">{o.label}</span>
                      </span>
                    ) : (
                      o.label
                    )}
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

export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  description,
  className = "",
  children,
  footer,
  initialFocus,
  returnFocus,
}) {
  const host = useContext(PortalHost);
  const previous = useRef(null);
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
            className={className ? `zt-dialog ${className}` : "zt-dialog"}
            {...(!description ? { "aria-describedby": undefined } : {})}
            onOpenAutoFocus={(e) => {
              previous.current = document.activeElement;
              if (initialFocus?.current) {
                e.preventDefault();
                initialFocus.current.focus();
              }
            }}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              const node = returnFocus?.current || previous.current;
              if (node?.isConnected) node.focus({ preventScroll: true });
            }}
          >
            <div className="zt-heading">
              {subtitle ? (
                <div className="zt-title-inline">
                  <Modal.Title>{title}</Modal.Title>
                  <span className="zt-title-slash" aria-hidden="true">/</span>
                  <span className="zt-title-context" title={subtitle}>{subtitle}</span>
                </div>
              ) : (
                <Modal.Title>{title}</Modal.Title>
              )}
              <Modal.Close asChild>
                <IconButton label="Zavřít" icon={X} />
              </Modal.Close>
            </div>
            <div className="zt-body">
              {description && (
                <Modal.Description>{description}</Modal.Description>
              )}
              {children}
            </div>
            {footer && <div className="zt-actions">{footer}</div>}
          </Modal.Content>
        </Modal.Portal>
      )}
    </Modal.Root>
  );
}
