import { supabase } from "../supabase.js";

/** Uloží dokončení prvního spuštění k profilu (platí na všech zařízeních). */
export async function markOnboardedDB(userId, at = new Date().toISOString()) {
  const { error } = await supabase.from("user_profiles").update({ onboarded_at: at }).eq("id", userId);
  if (error) throw error;
  return at;
}
