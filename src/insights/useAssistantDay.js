import { useState, useEffect } from "react";
import { getPragueDateKey } from "../services/taskStatsService.js";

export function useAssistantDay() {
  const [today, setToday] = useState(() => getPragueDateKey(Date.now()));
  useEffect(() => {
    const refresh = () => setToday(getPragueDateKey(Date.now()));
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return today;
}
