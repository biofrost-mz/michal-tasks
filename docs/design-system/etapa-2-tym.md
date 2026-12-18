# Etapa 2 · Nastavení → Členové týmu

18. 12. 2026 · pilot správy týmu v Reactu

## Jak ho otevřít

Po `npm run dev` otevři `/#workspace-settings` a vyber **Členové**. V přihlášeném účtu jde o skutečné úpravy dat. Pro zkoušení použij `/?team-demo=1`. Ukázka má vlastní místní data, přepínač uživatelů a neplatné odkazy. Volba **Obnovit ukázku** vrací výchozí tým.

Původní záložku lze ve vývoji porovnat přes `/?team=0#workspace-settings`, pokud prostředí nevynucuje nový vzhled. Produkční sestavení zatím používá původní záložku. Nový panel se zapíná při sestavení přes `VITE_TEAM_PILOT=true`. Kontroly zápisů v servisní vrstvě platí pro obě verze.

## Chování

- Seznam podporuje hledání bez diakritiky, filtr role, řazení, připnutí a detail s otevřenými úkoly po projektech. Od šířky obsahu 760 px stojí detail vedle seznamu. Na telefonu se otevírá ve spodním panelu.
- Demo ukazuje kreslené portréty. V aplikaci je dostupná vlastní místní ilustrace, u ostatních členů iniciály. Připnutí a názvy pozvánek jsou v místním úložišti oddělené podle uživatele a prostoru.
- Člen a pozorovatel mohou procházet tým. Správce spravuje členy a pozorovatele. Vlastník může spravovat také správce. Změny vlastní role ani odebrání sebe sama zde nejsou dostupné.
- Pozvánky se dělí na čekající a propadlé. U nové pozvánky se odkaz ukáže jen po vytvoření. Seznam nenačítá tokeny a aplikace neukládá odkazy do místního úložiště. Zrušení kontroluje prostor, nevyužitý odkaz a potvrzení aktualizace právě jednoho řádku.
- Při samostatném předání lze některé úkoly ponechat. Před odebráním člena nebo změnou na pozorovatele je nutné předat všechny jeho otevřené úkoly. Lze vybrat jednoho řešitele, zadat jednotlivé příjemce nebo práci rozdělit podle počtu otevřených úkolů. Model neposkytuje spolehlivé časové odhady.
- Předání používá stávající frontu změn úkolů. Každý zápis ověří prostor, původního řešitele a otevřený stav. Před změnou přístupu proběhne další dotaz na zbývající úkoly. Zápis členství ověřuje původní roli. Operace nejsou v jedné transakci. Při chybě zůstanou potvrzená předání uložená a panel ukáže jejich počet. Volba **Obnovit seznam** načte aktuální údaje znovu. Souběžné přiřazení po poslední kontrole by spolehlivě vyřešila až transakce na serveru.

## Před nasazením

Při kontrole metadat Supabase se ukázalo, že provozní pravidla pro pozvánky jsou širší než v místních migracích. Prověřit a omezit čtení mezi prostory a sjednotit oprávnění správců s pravidly pro vytváření pozvánek. Ověřit přístupy pomocí izolovaných účtů ve dvou prostorech. Kontrola nečetla obsah pozvánek a neměnila databázi ani Edge funkce.

## Kontroly

- `npm run lint`, `npm test` (267 testů ve 38 souborech), `npm run build` a sestavení se všemi pěti piloty. Lint hlásí dvě dřívější nadbytečné direktivy v TaskDrawer a WeeklyCleanup. Vite upozorňuje na velikost hlavního balíčku.
- `npm run test:team` spouští Chromium s testovací náhradou Supabase na šířkách 320, 390, 767, 768, 1024 a 1440 px. Ověřuje čtyři role, hledání, filtry, připnutí, pořadí zápisů, souběžné přidělení úkolu, pozvánky, rozdělení práce a původní záložku. Snímky jsou v `scratch/etapa2-team/`. Regresní kontrola `npm run test:workspace` prošla na stejných šířkách. Zápisy na živém účtu a fyzické zařízení zůstávají k ověření.
