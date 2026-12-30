import { Hourglass, LockOpen, Milestone } from "lucide-react";

const icons = { waiting: Hourglass, ready: LockOpen, next: Milestone };

export default function SignalIcon({ kind }) {
  const Icon = icons[kind];
  return (
    <span className={"za-signal-icon za-signal-" + kind} aria-hidden="true">
      <Icon size={17} />
    </span>
  );
}
