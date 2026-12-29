import { normalize } from "./suggestions.js";

const periods = { rano: 8, dopoledne: 10, poledne: 12, odpoledne: 15, vecer: 18 };

export function naturalHints(title, form, reminder, now = Date.now(), historicalPriority = null) {
  const text = normalize(title);
  const hints = {};
  if (!form.priority && !/\b(ne|neni|bez|nespecha|nenaleha)\b/.test(text)) {
    if (/\b(urgentne|urgentni|specha|dulezite|co nejdriv|vysoka priorita)\b/.test(text)) hints.priority = "high";
    else if (/\bnizka priorita\b/.test(text)) hints.priority = "low";
    else if (/\bstredni priorita\b/.test(text)) hints.priority = "medium";
    else if (historicalPriority) hints.priority = historicalPriority;
  }
  if (!reminder && form.dueDate) {
    const parts = text.split(" ").filter(word => Object.hasOwn(periods,word));
    if (parts.length === 1 && !/\b(ne|az po|bez pripominky)\b/.test(text)) {
      const time = String(periods[parts[0]]).padStart(2,"0")+":00";
      const date = new Date(form.dueDate+"T"+time+":00");
      if (date.getTime() > now) hints.reminder = { time, at: date.toISOString() };
    }
  }
  return hints;
}
