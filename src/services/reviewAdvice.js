import { supabase } from "../supabase.js";
import { parseAiJsonResult } from "../utils/aiErrors.js";
export async function reviewAdvice(rows) {
  const tasks = rows
    .slice(0, 15)
    .map(({ source: t, age }) => ({
      id: t.id,
      title: t.title,
      daysAgo: age,
      dueDate: t.dueDate,
      priority: t.priority,
    }));
  const { data, error } = await supabase.functions.invoke("ai-task-assist", {
    body: { action: "cleanup_review", tasks },
  });
  if (error || data?.error) throw Error("AI");
  const parsed = parseAiJsonResult(data?.result || "[]");
  const verdicts = new Map([
    ["done", "done"],
    ["snooze", "later"],
    ["split", "split"],
    ["delete", "trash"],
  ]);
  if (!Array.isArray(parsed)) throw Error("format");
  return Object.fromEntries(
    parsed
      .filter(
        (x) =>
          tasks.some((t) => t.id === x?.id) &&
          verdicts.has(x.verdict) &&
          typeof x.reason === "string" &&
          x.reason.trim(),
      )
      .map((x) => [x.id, { hint: x.reason, suggest: verdicts.get(x.verdict) }]),
  );
}
