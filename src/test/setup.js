import { vi } from "vitest";

// Testy nesmí záviset na .env; klient Supabase se v nich nepoužívá.
// Bez tohoto mocku by import src/supabase.js v DEV režimu (Vitest)
// bez VITE_SUPABASE_* proměnných hodil výjimku a shodil celý testovací
// soubor už při importu, jako se stalo v CI 18. 12. 2026.
// Testy, které potřebují konkrétní chování klienta, si vlastní
// vi.mock("../supabase.js", ...) definují samy a tenhle přepíšou.
vi.mock("../supabase.js", () => ({ supabase: {} }));
