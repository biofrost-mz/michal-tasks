# AI Roadmapa — Zentero (Michal Tasks)

Všech 5 AI Edge funkcí nyní sdílí jednotný backendový klient [`supabase/functions/_shared/ai.ts`](../supabase/functions/_shared/ai.ts) s perzistentním rate limitingem v tabulce `public.ai_rate_limits` a autentizací Google Gemini přes hlavičku `x-goog-api-key`.

## 1. Detail úkolu — AI Asistent ✅ HOTOVO

- **Edge funkce:** `gemini-task-optimize` (optimalizace názvu, projekt, tagy, časový odhad, podúkoly s Zod validací) a `ai-task-assist` (podúkoly, tagy, popis, priorita, práce s poznámkami, `draft_task`, `cleanup_review`).
- **Primární model:** `gemini-2.5-flash` (fallback `gemini-2.5-flash-lite`)
- **Záložní model:** `claude-haiku-4-5-20251001` (Anthropic Messages API)

## 2. AI Denní plán — Dashboard ✅ HOTOVO

- **Edge funkce:** `ai-daily-plan` (načte aktivní úkoly a projekty workspace ze Supabase, vyhodnotí WIP, vybere klíčový úkol dne a navrhne Focus Bloky).
- **Primární model:** `gemini-2.5-pro` (fallback `gemini-2.5-flash`)
- **Záložní model:** `claude-sonnet-4-5-20250929`

## 3. Chat s projektem & Projektový plánovač ✅ HOTOVO

- **Edge funkce:**
  - `gemini-project-chat` — konverzace nad kontextem projektu (`gemini-2.5-flash` / `claude-haiku-4-5-20251001`)
  - `ai-project-planner` — generování kompletní projektové struktury s Zod validací (`gemini-2.5-pro` / `claude-sonnet-4-5-20250929`)

## Přehled API klíčů (Supabase Edge Secrets)

| Poskytovatel | Modely | Secret |
| --- | --- | --- |
| Google Gemini (primární) | `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.5-pro` | `GOOGLE_GENERATIVE_AI_API_KEY` |
| Anthropic Claude (záloha) | `claude-haiku-4-5-20251001`, `claude-sonnet-4-5-20250929` | `ANTHROPIC_API_KEY` |
