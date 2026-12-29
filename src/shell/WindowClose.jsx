import React from "react";
import { ArrowLeft, X } from "lucide-react";

export default function WindowClose({ label = "Zavřít", back = false, onClick, className = "zs-icon-btn" }) {
  const Icon = back ? ArrowLeft : X;
  return (
    <button type="button" className={className + " zs-window-close"} aria-label={label} title={label} onClick={onClick}>
      <Icon size={20} aria-hidden="true" />
    </button>
  );
}
