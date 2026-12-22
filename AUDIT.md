# AUDIT.md — Documentazione tecnica per revisione esterna

**Progetto:** Ghisa (`package.json` v1.0.0)  
**Tipo:** Web app / PWA 100% lato client (React + TypeScript + Vite), interfaccia in italiano.  
**Architettura:** Nessun server, nessun database remoto, nessun login, nessuna chiamata API / LLM, nessuna API key.

---

## 1. Stato dei requisiti

Legenda stati: **fatto** (implementato e presente nei sorgenti), **parziale** (implementato con limiti o differenze esplicite rispetto alla specifica originale), **mancante** (non presente o rimosso su richiesta).

### Vincoli tecnici
| Requisito | Stato | File |
| --- | --- | --- |
| React + TypeScript + Vite solo lato client | fatto | `package.json`, `vite.config.ts`, `tsconfig.json`, `src/main.tsx` |
| Nessun server, database esterno, login, Gemini o API key | fatto | `src/` (zero chiamate `fetch`/`XMLHttpRequest`, zero SDK AI) |
| Configurazione `base` Vite per GitHub Pages | fatto | `vite.config.ts` (`process.env.VITE_BASE \|\| './'`), `.github/workflows/deploy.yml` |
| Routing compatibile con sottocartella (`HashRouter`) | fatto | `src/App.tsx` |
| Workflow GitHub Actions per deploy su GitHub Pages | fatto | `.github/workflows/deploy.yml` |
| PWA installabile (manifest + icone PNG/SVG/maskable + Apple touch icon) | fatto | `vite.config.ts` (`VitePWA`), `public/icon.svg`, `public/pwa-*.png`, `public/apple-touch-icon.png`, `index.html`, `src/hooks/usePWAInstall.ts` |
| Utilizzabile offline (Service Worker Workbox generato al build) | fatto | `vite.config.ts` (`workbox`), `src/main.tsx` (`registerSW`) |
| Persistenza locale sul dispositivo (IndexedDB) | fatto | `src/db.ts` (`idb`) |
| `.gitignore` con esclusione di `node_modules`, `dist`, `.env*` e allegati | fatto | `.gitignore` |
| Versioni esatte in `package.json` e `package-lock.json` generato da npm | fatto | `package.json`, `package-lock.json` |

### Import della scheda (`.docx` / `.pdf`)
| Requisito | Stato | File |
| --- | --- | --- |
| Lettura file `.docx` nel browser via `mammoth` | fatto | `src/parsers/fileParser.ts` (`extractTablesFromDocx`), `src/types-mammoth.d.ts` |
| Lettura file `.pdf` nel browser via `pdfjs-dist` (worker locale) | fatto | `src/parsers/fileParser.ts` (`extractTablesFromPdf`) |
| Collegamento automatico tabella generale ↔ sottotabelle varianti su 4 giorni | fatto | `src/parsers/programBuilder.ts` (`buildImportPreview`) |
| Gestione più settimane e selezione della settimana attiva/consultata | fatto | `src/pages/SchedaPage.tsx`, `src/pages/OggiPage.tsx`, `src/context/AppDataContext.tsx` |
| Anteprima modificabile prima del salvataggio | fatto | `src/pages/SchedaPage.tsx` |
| Segnalazione esplicita di celle mancanti, intestazioni duplicate o schemi ambigui senza inventare dati | fatto | `src/parsers/schemeParser.ts`, `src/parsers/programBuilder.ts` |
| Archivio multi-scheda (consultare schede vecchie senza sovrascriverle e scegliere quale attivare) | fatto | `src/pages/SchedaPage.tsx`, `src/context/AppDataContext.tsx` |

### Massimali e storico esercizi
| Requisito | Stato | File |
| --- | --- | --- |
| Sezione massimali 1RM per Squat, Panca e Stacco (SBD) | fatto | `src/pages/MassimaliPage.tsx` |
| Calcolo carichi da `%` con arrotondamento configurabile (default 2,5 kg) | fatto | `src/utils/weights.ts`, `src/components/SettingsSheet.tsx` |
| Visualizzazione formato `"75% · 105 kg"` | fatto | `src/utils/weights.ts` (`formatPercentAndKg`), `src/pages/OggiPage.tsx`, `src/pages/CalendarioPage.tsx` |
| Uso del massimale dell'alzata principale per le varianti, con override per singola variante (alzata o kg personalizzati) | fatto | `src/utils/weights.ts` (`resolveEffectiveMax`), `src/pages/MassimaliPage.tsx` |
| Storico massimali con data; sedute già registrate immutabili (snapshot) | fatto | `src/context/AppDataContext.tsx` (`snapshotMaxKg`, `snapshotMaxSource`, `snapshotRoundingStep`), `src/pages/MassimaliPage.tsx` |
| Registrazione pesi per **tutti** gli esercizi e storico dedicato per esercizio | fatto | `src/pages/OggiPage.tsx`, `src/pages/MassimaliPage.tsx` (scheda "Storico esercizi"), `src/context/AppDataContext.tsx` (`getAllExerciseHistory`) |

### Allenamento del giorno (`Oggi`)
| Requisito | Stato | File |
| --- | --- | --- |
| Scelta tra Giorno 1, 2, 3, 4 con proposta automatica del prossimo giorno | fatto | `src/context/AppDataContext.tsx` (`suggestedNextDay`), `src/pages/OggiPage.tsx` |
| Bozze isolate per combinazione `scheda + settimana + giorno` (nessuna sovrascrittura al cambio giorno/settimana, no-op su tap del giorno già attivo) | fatto | `src/utils/sessions.ts` (`buildDraftKey`, `findDraftForSlot`, `isSameActiveSlot`), `src/context/AppDataContext.tsx`, `src/pages/OggiPage.tsx` |
| Salvataggio immediato delle modifiche pendenti al cambio pagina o app in background (`unmount`, `visibilitychange`, `pagehide`) | fatto | `src/pages/OggiPage.tsx` (`flushPendingSave`) |
| Ricalcolo automatico dei `targetKg` nelle bozze al cambio di massimali, arrotondamento o override (senza toccare pesi scritti, note, spunte o sedute concluse) | fatto | `src/utils/sessions.ts` (`recalculateDraftTargets`), `src/context/AppDataContext.tsx` |
| Avanzamento automatico della settimana al completamento dei 4 giorni | fatto | `src/context/AppDataContext.tsx` (`completeSession`) |
| Nome, variante, serie, ripetizioni, peso, RPE, indicazioni testuali | fatto | `src/parsers/schemeParser.ts` (`resolveExercisePresentation`), `src/pages/OggiPage.tsx` |
| Top set cercato solo nella stessa scheda, stessa variante e settimane `<=` corrente, con provenienza visibile e inserimento/correzione manuale | fatto | `src/utils/sessions.ts` (`findLastTopSetInScope`), `src/context/AppDataContext.tsx`, `src/pages/OggiPage.tsx` |
| Spunta per ogni serie completata | fatto | `src/pages/OggiPage.tsx` |
| Input peso `kg` inline direttamente in ogni riga serie (ricalcolo live dei backoff collegati a top set `@RPE`) | fatto | `src/pages/OggiPage.tsx` (`handleSetWeightChange`) |
| Indicazione del peso/note della settimana precedente a parità di giorno (con priorità a `settimana - 1`, altrimenti ultima seduta stesso giorno) | fatto | `src/context/AppDataContext.tsx` (`getPreviousWeekLogForExercise`), `src/pages/OggiPage.tsx` |
| Campo di testo libero per note con salvataggio automatico | fatto | `src/pages/OggiPage.tsx` (`scheduleSave`, debounce 150 ms) |
| Pulsante "Concludi allenamento" | fatto | `src/pages/OggiPage.tsx` |
| Timer di recupero avviabile da ogni esercizio, durata configurabile (default 120 s), basato su orario di fine (`endAtMs`) per restare corretto dopo blocco schermo | fatto | `src/utils/restTimer.ts`, `src/components/RestTimerBar.tsx`, `src/components/SettingsSheet.tsx`, `src/pages/OggiPage.tsx` |
| Indicazione del recupero presente nella scheda (solo se esplicito, mai inventato) | fatto | `src/utils/sessions.ts` (`extractRestSecondsFromText`), `src/context/AppDataContext.tsx`, `src/pages/OggiPage.tsx` |

### Calendario
| Requisito | Stato | File |
| --- | --- | --- |
| Vista mensile con giorni allenati evidenziati in verde | fatto | `src/pages/CalendarioPage.tsx`, `src/utils/dates.ts` |
| Dettaglio giorno con giornata svolta, esercizi, pesi effettivi/target e note | fatto | `src/pages/CalendarioPage.tsx` |
| Aggiunta, modifica ed eliminazione di sedute passate | fatto | `src/pages/CalendarioPage.tsx` |
| Sedute aggiunte per date passate calcolate con il massimale valido in quella data (`m.date <= dateIso`) | fatto | `src/utils/weights.ts` (`getLatestMaxes`, `resolveEffectiveMax`), `src/context/AppDataContext.tsx`, `src/pages/CalendarioPage.tsx` |
| Modifica giorno/settimana senza sostituire gli esercizi; pulsante separato "Ricarica esercizi dalla scheda" con conferma | fatto | `src/pages/CalendarioPage.tsx` |
| Riepilogo sedute del mese e della settimana corrente (su 4) | fatto | `src/pages/CalendarioPage.tsx` |

### Backup, reset e design
| Requisito | Stato | File |
| --- | --- | --- |
| Esportazione e importazione JSON con validazione rigorosa (`app`, `version`, struttura sedute/esercizi/serie), anteprima conteggi (schede/sedute/massimali), avviso file vuoto e copia di sicurezza automatica prima di "Sostituisci" | fatto | `src/utils/backup.ts`, `src/db.ts`, `src/components/SettingsSheet.tsx` |
| Richiesta `navigator.storage.persist()` (gestendo rifiuto/non supportato), data ultimo backup e promemoria discreto dopo 14 giorni | fatto | `src/context/AppDataContext.tsx`, `src/utils/backup.ts`, `src/components/SettingsSheet.tsx`, `src/pages/OggiPage.tsx` |
| Azzera tutti i dati locali con doppia conferma | fatto | `src/db.ts` (`clearAllData`), `src/components/SettingsSheet.tsx` |
| Tema scuro e chiaro, sfondo pieno, accento unico (ambra), verde solo per completati | fatto | `src/index.css`, `src/components/SettingsSheet.tsx` |
| Barra di navigazione inferiore (`Oggi`, `Calendario`, `Scheda`, `Massimali`) | fatto | `src/components/Layout.tsx` |
| Test automatici con dati di esempio inventati | fatto | `tests/schemeParser.test.ts`, `tests/programBuilder.test.ts`, `tests/weights.test.ts`, `tests/dates.test.ts`, `tests/backup.test.ts`, `tests/sessions.test.ts` |

---

## 2. Struttura del progetto e flusso dei dati

```text
.
├── .github/workflows/deploy.yml   # CI/CD GitHub Pages (npm ci, lint, test, build con VITE_BASE)
├── .gitignore                     # Esclude node_modules, dist, .env*, public/assets/aistudio/
├── index.html                     # Entry HTML, meta PWA, font Google con fallback di sistema
├── package.json                   # Dipendenze con versioni esatte e script npm
├── package-lock.json              # Lockfile generato da npm 10.9.9
├── tsconfig.json                  # Configurazione TypeScript
├── vite.config.ts                 # Configurazione Vite + VitePWA + base dinamica
├── public/                        # Icone PWA (SVG + PNG standard/maskable + Apple Touch)
├── src/
│   ├── main.tsx                   # Bootstrap React + registrazione Service Worker in produzione
│   ├── App.tsx                    # AppDataProvider + HashRouter con 4 rotte
│   ├── index.css                  # Token tema scuro/chiaro e utility Tailwind CSS v4
│   ├── types.ts                   # Tipi condivisi di dominio e backup
│   ├── types-mammoth.d.ts         # Dichiarazioni TypeScript minimali per mammoth
│   ├── db.ts                      # Layer IndexedDB (ghisa-db v1) via idb
│   ├── context/
│   │   └── AppDataContext.tsx     # Stato reattivo, snapshot sedute, avanzamento settimana, storico
│   ├── hooks/
│   │   └── usePWAInstall.ts       # Gestione prompt installazione e guida iOS
│   ├── parsers/                   # Logica pura separata dalla UI
│   │   ├── fileParser.ts          # Estrazione tabelle reali da .docx (mammoth) e .pdf (pdfjs-dist)
│   │   ├── programBuilder.ts      # Costruzione struttura 4 giorni e linking sottotabelle
│   │   └── schemeParser.ts        # Parsing schemi italiani, formato canonico e risoluzione vista
│   ├── utils/                     # Logica pura riutilizzabile e testabile in Node
│   │   ├── backup.ts              # Serializzazione, validazione rigorosa, anteprima, promemoria 14g e merge JSON
│   │   ├── dates.ts               # Date ISO locali, settimane ISO lun-dom, griglia mensile
│   │   ├── restTimer.ts           # Calcolo timer su endAtMs, formattazione e persistenza localStorage
│   │   ├── sessions.ts            # Chiavi bozze, ricalcolo target sicuro, top set scoped, estrazione recupero esplicito
│   │   └── weights.ts             # Arrotondamenti, % su 1RM (anche storici per data), rilevazione alzata, override varianti
│   ├── components/
│   │   ├── Layout.tsx             # Header, badge offline, nav desktop e tab bar inferiore mobile
│   │   ├── RestTimerBar.tsx       # Barra inferiore timer recupero con resync su visibilitychange/focus
│   │   └── SettingsSheet.tsx      # Tema, arrotondamento, durata recupero, stato persistenza, backup con anteprima, reset
│   └── pages/
│       ├── OggiPage.tsx           # Bozze per slot, flush automatico, top set con provenienza, recupero e promemoria backup
│       ├── CalendarioPage.tsx     # Vista mensile verde, riepiloghi, CRUD sedute passate con 1RM storico e ricarica confermata
│       ├── SchedaPage.tsx         # Upload .docx/.pdf, anteprima modificabile, archivio multi-scheda
│       └── MassimaliPage.tsx      # Massimali SBD, override varianti e storico di tutti gli esercizi
└── tests/                         # Suite automatica node:test (42 test con dati inventati)
    ├── backup.test.ts
    ├── dates.test.ts
    ├── programBuilder.test.ts
    ├── schemeParser.test.ts
    ├── sessions.test.ts
    └── weights.test.ts
```

**Flusso dei dati:**
1. **Importazione:** `SchedaPage` legge il file utente → `extractTablesFromFile` restituisce `RawTableData[]` → `buildImportPreview` genera `ParsedImportPreview` (zero scritture su DB finché l'utente non preme "Salva scheda").
2. **Persistenza:** al salvataggio, `AppDataContext` invoca `src/db.ts` che scrive su `ghisa-db` (`IndexedDB`). All'avvio richiede `navigator.storage.persist()` se supportato, gestendo rifiuto o assenza dell'API senza bloccare l'app.
3. **Esecuzione allenamento e bozze multiple:** ogni combinazione `programId + week + day` mantiene la propria bozza (`status: 'in_progress'`). `startOrSwitchSession` riapre una bozza esistente senza mai sovrascriverla; `buildExercisesForDay` usa `asOfDate` per i massimali storici, `findLastTopSetInScope` per i riferimenti al top set e `extractRestSecondsFromText` per i soli recuperi espliciti. Le modifiche pendenti vengono salvate al cambio pagina o quando l'app passa in background (`visibilitychange`/`pagehide`).
4. **Ricalcolo massimali su bozze:** al cambio di massimali, `roundingStep` o `variantOverrides`, `recalculateDraftTargets` aggiorna solo `targetKg` e i campi `snapshot*` delle bozze aperte, lasciando intatti `actualKg`, note, spunte e tutte le sedute concluse.
5. **Avanzamento settimana:** in `completeSession`, quando tutti e 4 i giorni (`1..4`) della settimana attiva risultano `completed` per la scheda attiva, `activeWeek` incrementa automaticamente di `1` (fino a `totalWeeks`).
6. **Backup:** `SettingsSheet` passa da `AppDataContext` → `src/utils/backup.ts` (validazione rigorosa, anteprima conteggi, avviso file vuoto) → download automatico di copia locale prima di `replace` → `src/db.ts` (scrittura transazionale IndexedDB) → salvataggio di `lastBackupAt` all'export.

---

## 3. Interpretazione della scheda e ipotesi adottate

Nessun contenuto personale né dati della scheda privata dell'utente sono inclusi nel codice o nei test. Le regole di parsing implementate in `src/parsers/schemeParser.ts` e `src/parsers/programBuilder.ts` adottano queste convenzioni generali:

1. **Struttura attesa del documento:**
   - Una **tabella generale** con fino a 4 colonne corrispondenti ai giorni 1–4 (intestazioni riconosciute es. `GIORNO UNO..QUATTRO`, `GIORNO 1..4`, `DAY 1..4`). Le celle contrassegnate dalla parola `SCHEMA` rimandano alle sottotabelle.
   - Una o più **sottotabelle settimanali** con prima colonna `SETTIMANA` (o numeri progressivi `1, 2, 3...`) e colonne successive dedicate alle singole alzate o varianti.
2. **Notazione serie/ripetizioni del coaching italiano:**
   - **Con suffisso `s` / `sr` / `serie`** (es. `4X3s`, `65% 5X2s`): **primo numero = ripetizioni, secondo numero = serie** → mostrato sempre in formato canonico `SERIE×RIP` (`3×4`, `2×5 · 65%`).
   - **Senza suffisso `s`** (es. `3X8`, `4X4X65%`): **primo numero = serie, secondo numero = ripetizioni** → mostrato come `3×8`, `4×4 · 65%`.
   - **Liste separate da virgola** (es. `65% 2,4,6` o con virgola finale): ogni numero genera una riga serie individuale con la stessa percentuale (`2/4/6 · 65%`).
   - **Blocchi multipli sulla stessa riga** separati da `+` o `,` (es. `2X8, 2X15`): espansi in prescrizioni distinte (`2×8 + 2×15`).
   - **Top set `@RPE` + backoff `%`**: il primo viene contrassegnato `isTopSet`; i backoff successivi sulla stessa cella hanno `percentRef: 'topset'` e si ricalcolano dal peso inserito nel top set.
   - **Istruzioni multi-riga con riferimento a un carico precedente**: se una riga contiene espressioni come `USA IL PESO DEL` / `STESSO PESO` e termina con preposizione (`DEL`, `DELLO`, `DELLA`, `DI`, ecc.), la riga seguente di tipo `N@RPE` viene fusa nell'istruzione testuale e **non** genera una serie fittizia da eseguire.
   - **Sostituzioni nome e modificatori brevi**: righe di solo testo senza cifre contenenti parole chiave di esercizio sostituiscono il titolo per quella settimana; righe di solo testo brevi senza parole chiave diventano sottotitolo/modificatore.
   - **Refusi noti tipo `4X2Xs 90%`**: interpretati come `2×4 · 90%` e segnalati con avviso esplicito.
   - **Testi non riconosciuti** (inclusi testi con cifre non riconducibili a pattern noti, es. `"AMRAP 3 minuti"`): preservati letteralmente con `ambiguous: true` e avviso, senza inventare numeri.
3. **Abbinamento delle sottotabelle:**
   - Passaggio 1: corrispondenza esatta sul nome normalizzato, **solo** se univoca e se l'alzata non ha intestazioni duplicate nelle sottotabelle.
   - Passaggio 2: assegnazione in ordine naturale (Giorno 1 → Giorno 4) per stessa alzata principale o corrispondenza parziale testuale; se esistono intestazioni duplicate, viene generato un avviso globale per invitare l'utente a verificare in anteprima.
   - Le voci `SCHEMA` senza sottotabella abbinata generano un avviso esplicito.
4. **Rilevazione alzata (`detectLiftFromName`):**
   - Riconosce `squat`, `panca`/`bench`, `stacco`/`deadlift`; esclude falsi positivi comuni come `good morning`, `stacco rumeno`/`rdl` e `pressa`.
5. **Presentazione dinamica:**
   - `resolveExercisePresentation` riparsa dinamicamente il campo `raw` delle settimane così anche schede importate in versioni precedenti dell'app ricevono le regole canoniche senza migrazioni distruttive.

---

## 4. Schema dei dati salvati sul dispositivo (`IndexedDB`)

Nome database: **`ghisa-db`**, versione schema: **`1`**.

Object store:
1. **`programs`** (`keyPath: 'id'`): oggetti `WorkoutProgram`
   - `id`, `name`, `importedAt` (ISO), `sourceFileName`, `totalWeeks`, `activeWeek`, `dayLabels` (`Record<1|2|3|4, string>`), `exercises: ExercisePlan[]`, `subtables: SubtableColumn[]`.
2. **`sessions`** (`keyPath: 'id'`, indici `by-date` su `date`, `by-status` su `status`): oggetti `WorkoutSession`
   - `id`, `date` (`YYYY-MM-DD`), `day` (`1..4`), `week`, `programId?`, `programName?`, `startedAt`, `completedAt?`, `status` (`'in_progress' | 'completed'`), `sessionNote?`, `exercises: LoggedExercise[]`.
   - Ogni `LoggedExercise` conserva `snapshotMaxKg`, `snapshotMaxSource`, `snapshotRoundingStep`, `topSetKg`, `topSetSource?`, `restSec?` e `sets: LoggedSet[]` con `actualKg` e `targetKg` congelati al momento della conclusione della seduta.
3. **`maxes`** (`keyPath: 'id'`, indici `by-lift` su `lift`, `by-date` su `date`): oggetti `MaxRecord`
   - `id`, `lift` (`'squat' | 'panca' | 'stacco'`), `weight` (number), `date` (`YYYY-MM-DD`), `note?`.
4. **`kv`** (chiavi arbitrarie): attualmente memorizza la sola chiave `'settings'` di tipo `AppSettings`:
   - `theme`: `'dark' | 'light'` (default `'dark'`)
   - `roundingStep`: `number` (default `2.5`)
   - `defaultRestSec`: `number` (default `120`)
   - `variantOverrides`: `Record<string, { lift?: LiftKey; customMaxKg?: number }>`
   - `lastCompletedDay?`: `1 | 2 | 3 | 4`
   - `activeProgramId?`: `string`
   - `lastBackupAt?`: `string` (ISO-8601)

**Chiave `localStorage` per timer di recupero:**
- **`ghisa-rest-timer-v1`**: memorizza `{ endAtMs, durationSec, label }` così il conto alla rovescia resta corretto dopo blocco schermo o ricaricamento della pagina.

**Formato backup JSON (`src/utils/backup.ts`):**
```json
{
  "app": "ghisa",
  "version": 1,
  "exportedAt": "ISO-8601",
  "programs": [],
  "sessions": [],
  "maxes": [],
  "settings": { "theme": "dark", "roundingStep": 2.5, "defaultRestSec": 120, "variantOverrides": {} }
}
```
- Validazione in ingresso (`validateBackupPayload`): richiede `app === 'ghisa'`, `version === 1`, e valida la struttura di `programs`, `sessions` (inclusi `exercises` e `sets` con `id`, `completed`, `repsLabel`, pesi numerici validi) e `maxes`; sanitizza `theme`, `roundingStep`, `defaultRestSec`, `lastBackupAt` e `variantOverrides`, scartando silenziosamente eventuali campi legacy obsoleti (es. `soundEnabled`). I backup Ghisa v1 già esportati restano leggibili.
- Modalità **`replace`**: richiede conferma esplicita, scarica automaticamente una copia JSON dei dati attuali, svuota `programs`, `sessions`, `maxes` e sovrascrive `settings`.
- Modalità **`merge`**: fa upsert per `id` su `programs`, `sessions`, `maxes`, mantenendo le impostazioni correnti con fallback a quelle del backup e unendo `variantOverrides` (prevalgono le chiavi già presenti sul dispositivo).

---

## 5. Librerie utilizzate

### Runtime (`dependencies`)
| Libreria | Versione esatta | Motivo |
| --- | --- | --- |
| `react` | `19.3.1` | Libreria UI |
| `react-dom` | `19.3.1` | Rendering DOM di React |
| `react-router-dom` | `7.18.8` | Routing client-side con `HashRouter` compatibile con GitHub Pages |
| `idb` | `8.0.4` | Wrapper Promise leggero su IndexedDB |
| `lucide-react` | `0.546.0` | Icone vettoriali sobrie (nessuna emoji usata come icona) |
| `mammoth` | `1.13.1` | Conversione HTML lato client di file `.docx` per leggere tabelle e sfondi |
| `pdfjs-dist` | `6.5.438` | Estrazione testo e linee vettoriali lato client da file `.pdf` (worker bundle locale) |

### Sviluppo e build (`devDependencies`)
| Libreria | Versione esatta | Motivo |
| --- | --- | --- |
| `vite` | `8.4.5` | Dev server e bundler di produzione |
| `@vitejs/plugin-react` | `6.4.0` | Supporto JSX/React per Vite |
| `@tailwindcss/vite` | `4.3.5` | Integrazione Tailwind CSS v4 in Vite |
| `tailwindcss` | `4.3.5` | Styling utility-first e token dark/light |
| `vite-plugin-pwa` | `2.0.0` | Generazione `manifest.webmanifest` e Service Worker Workbox |
| `typescript` | `7.1.2` | Type checking statico (`tsc --noEmit`) |
| `tsx` | `4.23.16` | Esecuzione diretta dei test TypeScript via `node:test` |
| `@types/node` | `22.20.8` | Tipi Node per configurazione e test |
| `@types/react` | `19.3.4` | Tipi TypeScript per React |
| `@types/react-dom` | `19.3.0` | Tipi TypeScript per React DOM |

---

## 6. Limiti noti, casi non gestiti e verifica effettiva

### Limiti noti e punti incerti
- **Estrazione tabelle PDF:** l'algoritmo in `src/parsers/fileParser.ts` usa la operator list vettoriale (`constructPath` di `pdfjs-dist` v6) per ricostruire celle delimitate da bordi. Funziona bene con PDF esportati da Google Docs/Word con bordi visibili; **non** gestisce PDF scansionati (immagini/OCR) né tabelle con celle unite (`rowspan`/`colspan`) complesse. In assenza di bordi usa un fallback di clustering spaziale X/Y meno preciso.
- **Colore di evidenziazione `.docx`:** `mammoth.convertToHtml` non sempre preserva lo shading di tutte le celle di Word/Google Docs; l'import funziona comunque perché l'abbinamento si basa sulla parola `SCHEMA` e sulle intestazioni.
- **Modifica ricollegamento manuale sottotabelle:** la funzione `relinkExerciseToSubtable` esiste ed è testata in `src/parsers/programBuilder.ts`, ma nell'UI di `SchedaPage` è stata rimossa la tendina manuale su richiesta dell'utente (l'abbinamento avviene in automatico e l'utente modifica direttamente il testo delle settimane nell'anteprima).
- **Font Google offline:** `index.html` richiede i font da `fonts.googleapis.com`; il Service Worker li mette in cache `CacheFirst` dopo il primo caricamento online. Se il primo avvio assoluto avviene offline, il browser usa i font di sistema di fallback.
- **Riepilogo `Storico esercizi`:** raggruppa gli esercizi per nome normalizzato (`normalizeVariantKey(ex.name)`). Se una settimana sostituisce il nome esercizio (es. una variante diversa), lo storico la registra sotto il nuovo nome effettivamente eseguito.
- **File di scaffolding dell'ambiente host:** nella root sono presenti `.env.example` (solo stringhe placeholder di esempio, nessun file `.env` e nessuna chiave reale) e `metadata.json` (con la capability di piattaforma dichiarata dallo spazio di lavoro). Nessun file in `src/` o `tests/` legge variabili d'ambiente o effettua chiamate a servizi esterni/AI.

### Cosa è stato verificato e cosa NO
- **Verificato in questo ambiente (ultimo aggiornamento):**
  - `npm test` → **42/42 test passati** (0 falliti, 12 suite).
  - `npm run lint` (`tsc --noEmit`) → **0 errori**.
  - `compile_applet` (build di produzione Vite) → **build riuscito**.
  - Controllo statico `grep` su `src/`, `tests/`, `AUDIT.md` → assenza di API key, `TODO`/`FIXME`, `console.log` o dati personali nei sorgenti.
- **Verificato in precedenza (non rieseguito in questo aggiornamento):**
  - `npm install --package-lock-only --no-audit --no-fund` (`package-lock.json` invariato in questo aggiornamento).
  - Ispezione manuale della cartella `dist/` (`manifest.webmanifest`, `sw.js`, icone) e rigenerazione di `public/ghisa-audit.zip` (lo zip precedente **non** include le 7 correzioni di questo aggiornamento).
- **NON verificato in questo ambiente:**
  - Deploy reale su GitHub Pages con sottocartella (`VITE_BASE=/nome-repo/`).
  - Esecuzione end-to-end su smartphone fisico: installazione PWA, comportamento offline reale, `navigator.storage.persist()` reale e precisione del timer dopo blocco schermo reale.
  - Import end-to-end nel browser di un file `.docx` binario reale tramite `mammoth` (sono stati verificati unitariamente `buildImportPreview` e `schemeParser`, non un file `.docx` binario creato da Word/Google Docs).
  - Test E2E browser su IndexedDB reale (`src/db.ts`), download automatico pre-sostituzione in `SettingsSheet` e salvataggio su `visibilitychange`/`pagehide`.

---

## 7. Comandi utili

```bash
# Installazione riproducibile da package-lock.json
npm ci

# Avvio in locale (porta 3000)
npm run dev

# Verifica tipi TypeScript
npm run lint

# Esecuzione test automatici
npm test

# Build di produzione (base relativa "./")
npm run build

# Build per GitHub Pages (sostituire "nome-repo" con il nome del repository)
VITE_BASE=/nome-repo/ npm run build

# Anteprima locale della build di produzione
npm run preview
```
