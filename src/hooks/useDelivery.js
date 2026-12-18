import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_NOTIFICATION_PREFS as defaults,
  fetchNotificationPreferences,
  saveNotificationPreferences,
} from "../services/notificationPreferencesService.js";
import { readPushPrivacy, writePushPrivacy } from "../services/pushPrivacy.js";

const account = {
  load: fetchNotificationPreferences,
  save: saveNotificationPreferences,
  privacy: readPushPrivacy,
  hide: writePushPrivacy,
};

export function useDelivery(userId, service = account) {
  const [prefs, setPrefs] = useState(null);
  const [hidden, setHidden] = useState(null);
  const [privacyError, privacyWarn] = useState(false);
  const [failed, fail] = useState(false);
  const [retry, attempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, warn] = useState("");
  const [undo, setUndo] = useState(null);
  const lock = useRef(false);
  useEffect(() => {
    let active = true;
    service
      .load(userId)
      .then((value) => {
        if (active) setPrefs(value);
      })
      .catch(() => {
        if (active) fail(true);
      });
    service
      .privacy()
      .then((value) => {
        if (active) setHidden(value);
      })
      .catch(() => {
        if (active) privacyWarn(true);
      });
    return () => {
      active = false;
    };
  }, [userId, service, retry]);
  async function change(patch, reset = false) {
    if (lock.current || !prefs) return;
    lock.current = true;
    setSaving(true);
    warn("");
    try {
      if ("hidden" in patch) {
        await service.hide(patch.hidden);
        setHidden(patch.hidden);
      } else {
        // A single-channel edit must not overwrite changes made on another device.
        await service.save(userId, patch);
        setPrefs({ ...prefs, ...patch });
        setUndo(
          reset
            ? Object.fromEntries(
                Object.keys(defaults).map((k) => [k, prefs[k]]),
              )
            : null,
        );
      }
      return true;
    } catch {
      warn("Změnu se nepodařilo uložit. Zkus to znovu.");
      return false;
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  return {
    prefs,
    hidden,
    failed,
    saving,
    error,
    privacyError,
    undo,
    change,
    retry: () => {
      fail(false);
      privacyWarn(false);
      attempt((n) => n + 1);
    },
    reset: () => change(defaults, true),
    isDefault:
      !!prefs && Object.entries(defaults).every(([k, v]) => v === prefs[k]),
  };
}
