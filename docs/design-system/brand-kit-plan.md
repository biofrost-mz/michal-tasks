# Nové logo a ikony · plán a stav implementace

Zdroj: `zentero-brand-kit.zip` a „Produkční Brand Kit & Asset Exporter“ (Z1.1 „Přesný řez“, mřížka 64×64), dodané 19. 12. 2026.

## Stav (19. 12.)

Fáze 1–5 jsou hotové ve větvi `claude/etapa6-integrace`:
- **Rozhodnutí Michala:** favicona ve variantě „Favicon-opt“ (širší spára, čitelnější v 16 px). Sdílecí obrázek bez domény `zentero.app`. OG meta míří na `tasks.zichmichal.cz`.
- **Komponenta:** `src/brand/ZenteroLogo.jsx` (`ZenteroLogo`, `ZenteroMark`, `ZenteroWordmark`, `MARK_PATHS`, `CLAIM`) a `brand.css`, test `ZenteroLogo.test.jsx`.
- **Soubory:** odstraněné `icon.svg`, `icon-zentero.svg` (1,1 MB) a `icon-zentero-opt.svg`, na žádný se neodkazovalo.
- **Ověření:** lint, 436 testů, build (precache obsahuje nové ikony), `test:boot`, `auth`, `shell`, `pwa-update`, `design`, `delivery`, `onboarding` a `feedback`.
- **Zbývá:** ověřit na iPhonu (odebrat a znovu přidat na plochu) a ikonu v Androidu. E-maily dostanou nové logo samy přes `icon-zentero.png`.

## Co kit obsahuje

- **Znak:** dva zrcadlové lichoběžníky tvořící „Z“, 180° symetrie, plochý vektor bez efektů.
- **Lockup:** znak + `zentero` (malými písmeny, Space Grotesk 600, doladěné mezery u `nt` a `te`).
- **Barvy:** Primary `#00783D` (světlý), Accent `#49E68A` (tmavý), Dark Forest `#10271E` (podklad ikon), pozadí `#F4F7F5` / `#101614`, text `#14241F` / `#EEF6F2`. Odpovídají současným tokenům `--zt-*`.
- **Soubory:** `favicon.svg` (sám se přepíná světlý/tmavý), `favicon-16/32.png`, `apple-touch-icon.png` (180), `icon-192/512.png`, `icon-maskable-512.png` (80% bezpečná zóna), `badge-monochrome-96.png` (bílý znak pro notifikace), `logo-mark-light/dark/mono.svg`, `og-image.png` (1200×630), `manifest.webmanifest`, `ZenteroLogo.tsx`, `tokens.css`.
- **Pravidla:** v ikoně aplikace jen znak, bez textu a claimu. Claim „Vše na místě. V hlavě klid.“ jen na přihlášení, webu a OG kartě, ne na startovací obrazovce. Žádné gradienty, stíny ani záře. Oranžová a zlatá v logu zakázané. Minimum 16 px, ochranná zóna 0,25× výšky znaku.

## Kde je dnes staré logo

| Místo | Soubor | Dnes |
| --- | --- | --- |
| Favicona, ikona plochy, manifest | `index.html`, `public/manifest.json`, `public/icon-192/512.png`, `apple-touch-icon.png` | staré PNG; maskable sdílí soubor s `any` |
| Barva systémové lišty | `index.html`, `src/App.jsx:339` | `#101614`, za běhu staré `#0e1118` / `#ffffff` |
| Levý panel (nový obal) | `src/shell/Sidebar.jsx`, `.zs-logo` | písmeno „Z“ v zeleném čtverci |
| Levý panel (`?nav=0`) | `src/components/MZLogo.jsx` → `icon-zentero.png` | stará ikona se září |
| Startovací obrazovka | `index.html` (statická), `src/boot/BootScreen.jsx` | `icon-192.png` + „Zen**tero**“ dvoubarevně |
| Přihlášení | `src/auth/AuthScreen.jsx` (`Brand`) | `icon-192.png` + „Zentero“ |
| Náhled doručování | `src/pages/DeliveryArt.jsx` (`Logo`) | vlastní kreslené „Z“ |
| Push notifikace | `src/services/pushPrivacy.js` | `icon` i `badge` = `icon-192.png` |
| E-maily | `supabase/functions/{task,daily}-reminders` | `${APP_URL}/icon-zentero.png` |

## Fáze

### 1. Soubory a manifest
- Zkopírovat assety z kitu do `public/`. Staré názvy, na které se odkazuje zvenku, zachovat s novým obsahem:
  - `icon-zentero.png`: e-maily pak ukážou nové logo **bez nasazení Edge funkcí**;
  - `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`.
- `public/manifest.json`: zachovat název souboru (odkazuje na něj `index.html` a nainstalované PWA). Doplnit:
  - samostatnou `icon-maskable-512.png` s `purpose: "maskable"`;
  - barvy `background_color: #101614` a `theme_color: #10271E`;
  - popis s claimem.
- Nepoužívané staré soubory `icon.svg`, `icon-zentero.svg` a `icon-zentero-opt.svg` smazat po ověření, že na ně nic neodkazuje.

### 2. Hlavička a barva lišty
- `index.html`:
  - `favicon.svg` + PNG záloha, `apple-touch-icon` se `sizes`;
  - dvojice `theme-color` (světlý `#F4F7F5`, tmavý `#101614`);
  - OG meta (titulek, popis, `og-image.png`, rozměry).
- `src/App.jsx`: za běhu nastavovat `#101614` / `#F4F7F5` místo starých barev.

### 3. Komponenta loga
- `src/brand/ZenteroLogo.jsx` + `brand.css`: převod `ZenteroLogo.tsx` do JSX.
  - Bez Tailwindu, který aplikace nemá.
  - Varianty `light`, `dark`, `mono` a `auto` (podle `data-mode` / `dk`).
  - `showWordmark` a `claim`.
- Logo má pevné brand barvy. Nemění se s akcentem, který si uživatel zvolí ve Vzhledu, protože kit zakazuje jiné barvy loga.
- Font nápisu: `Space Grotesk Variable` je už v aplikaci (`src/design/fonts.css`). Nic se nestahuje.
- Unit test: varianty, `aria` (znak skrytý, když je vedle nápis), mono = `currentColor`.

### 4. Použití v rozhraní
- **Levý panel nového obalu:** znak + `zentero` místo písmene „Z“. Ve sbaleném panelu jen znak.
- **`MZLogo` (stará navigace):** přesměrovat na `ZenteroLogo`, bez záře.
- **Startovací obrazovka** (statická v `index.html` i `BootScreen`):
  - inline SVG znak, aby se nemusel stahovat obrázek;
  - nápis `zentero` jednobarevně, bez claimu.
- **Přihlášení:** lockup a pod ním claim (kit ho tam výslovně povoluje).
- **Náhled doručování a DesignLab:** nový znak.

### 5. Notifikace
- `pushPrivacy.js`: `icon` = nová `icon-192.png`, `badge` = `badge-monochrome-96.png`. Android vykreslí bílý znak ve stavové liště.

### 6. Ověření a vydání
- `npm run lint`, `npm test` a `npm run build`. V precache service workeru musí být nové soubory.
- Kontroly `test:boot`, `test:auth`, `test:shell`, `test:pwa-update`, `test:design`, `test:delivery`, `test:onboarding`.
- Snímky loga ve světlém i tmavém režimu, na mobilu i počítači a ve sbaleném panelu.
- **iPhone:** iOS si ikonu na ploše pamatuje. Nová se objeví až po odebrání a novém přidání Zentera na plochu. Data zůstanou, přihlášení možná bude potřeba zopakovat.
- Push na `main` jen se souhlasem. Žádná migrace ani nasazení Edge funkce nejsou potřeba.

## Otevřené otázky

1. **Doména v OG obrázku:** kit má `zentero.app` v obrázku i v OG meta, aplikace běží na `tasks.zichmichal.cz`. Varianty:
   - přegenerovat OG obrázek bez domény a meta nasměrovat na `tasks.zichmichal.cz`;
   - nechat `zentero.app`, pokud se na ni chystáš přejít.
2. **Favicona:** standardní Z1.1, nebo varianta „Favicon-opt“ se širší spárou, čitelnější v 16 px? Kit v zipu obsahuje standardní.
3. **Písmo rozhraní:** kit uvádí Inter jako hlavní písmo. Aplikace dnes používá Satoshi a volbu písma ve Vzhledu. Navrhuji to nechat beze změny, logo se týká jen nápisu `zentero`.
