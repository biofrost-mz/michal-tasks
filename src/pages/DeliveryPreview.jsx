import { useState, useEffect } from "react";
import {
  AlarmClock,
  Sunrise,
  Smartphone,
  Mail,
} from "lucide-react";
import { Panel } from "../components/ui/index.js";
import { SegmentedControl } from "../design/Controls.jsx";
import {
  localDate,
  nextDelivery,
  sampleSchedule,
} from "../context/deliveryPreview.js";
import { MailPreview, PushPreview } from "./DeliveryArt.jsx";

export const types = [
  {
    value: "daily_digest",
    label: (
      <>
        <Sunrise />
        Denní souhrn
      </>
    ),
  },
  {
    value: "task_reminders",
    label: (
      <>
        <AlarmClock />
        Připomínka
      </>
    ),
  },
];
const channels = [
  {
    value: "push",
    label: (
      <>
        <Smartphone />
        Push
      </>
    ),
  },
  {
    value: "email",
    label: (
      <>
        <Mail />
        E-mail
      </>
    ),
  },
];
export function DeliveryPreview({
  prefs,
  hidden,
  device,
  channel,
  setChannel,
  type,
  setType,
}) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const push = channel === "push";
  const digest = type === "daily_digest";
  const { at } = nextDelivery(
    { ...prefs, ...sampleSchedule },
    channel,
    type,
    now,
  );
  const { time, date } = localDate(at);
  const reason = !prefs[channel + "_" + type]
    ? "V účtu vypnuto"
    : push && !device
      ? "Push na zařízení je vypnutý"
      : "";
  return (
    <div className="dn-preview">
      <Panel>
        <div className="dn-between">
          <h3>
            <i />
            Náhled
          </h3>
          <SegmentedControl
            label="Kanál náhledu"
            options={channels}
            value={channel}
            onChange={setChannel}
          />
        </div>
        {push ? (
          <PushPreview
            digest={digest}
            time={time}
            date={date}
            privateMode={hidden}
          />
        ) : (
          <MailPreview digest={digest} time={time} date={date} />
        )}
        <SegmentedControl
          label="Obsah náhledu"
          options={types}
          value={type}
          onChange={setType}
        />
        {reason && <small className="dn-warning">{reason}</small>}
      </Panel>
    </div>
  );
}
