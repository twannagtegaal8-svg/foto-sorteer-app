# Foto-sorteer-app Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Een website waarin je onbeperkt foto's en video's gooit, die zichzelf in mappen sorteert (jaar > categorie, foto's en video's apart) en de mappen naar je schijf schrijft of als zip geeft.

**Architecture:** Statische single-page app, alles draait in de browser (geen server, geen upload). Pure logica (metadata, plaatsen, reizen, planner, gezichtsmatching) staat los van de browser-API's en wordt met unit tests gedekt. AI (inhoud, gezichten) zit achter kleine interfaces, zodat tests met nepimplementaties draaien.

**Tech Stack:** Vite, TypeScript, Vitest, vanilla TS voor de UI. Bibliotheken (bouwer controleert de actuele API in de docs voor gebruik): `exifr` (foto-EXIF), een in-browser zero-shot beeldmodel (bijv. `@huggingface/transformers` met CLIP) voor inhoud, een in-browser gezichtsbibliotheek (bijv. `@vladmandic/human`) voor gezichten, `fflate` voor zip, `idb-keyval` voor opslag, een offline plaatsenbestand (GeoNames `cities15000`, gebundeld als JSON).

**Spec:** `docs/superpowers/specs/2026-12-06-foto-sorteer-app-design.md`

## Global Constraints

- Foto's en video's verlaten het apparaat nooit: geen upload, geen coördinaten naar externe diensten, geen analytics.
- Bronbestanden worden nooit gewijzigd of verwijderd; bestanden worden alleen gekopieerd. Nooit overschrijven: bij gelijke naam komt ` (2)`, ` (3)` achter de naam.
- Mappenstructuur exact: `Foto's {jaar}/Foto's {categorie}/bestand` en `Video's {jaar}/Video's {categorie}/bestand`.
- Eén plek per bestand. Voorrang categorie: Vakantie > Familie/Vrienden > inhoud (bijv. "Eten") > "Overig".
- Nederlandstalige interface en mapnamen; landnamen via `Intl.DisplayNames('nl')`.
- Vraag "Is dit familie?" is per persoon (gezichtsgroep), nooit per foto. Knoppen: Ja / Nee / Vriend / Overslaan.
- Geheugen (personen en antwoorden) staat per apparaat in IndexedDB en is te exporteren/importeren als JSON-bestand.
- Computer (Chrome/Edge): schrijven naar gekozen doelmap via File System Access API. Overal anders (ook telefoon): zip per map.
- Verwerking in kleine batches met voortgang; mag geen vaste limiet op aantal bestanden bevatten.

## Review Focus

- Foto/video zonder datum of GPS (bijv. uit WhatsApp): hoort in `... Onbekend jaar/... Overig`, niet crashen.
- HEIC-foto's (iPhone) die de browser niet kan decoderen: metadata-sortering werkt, inhoud/gezichten worden overgeslagen, bestand komt toch in een map.
- Twee bestanden met dezelfde naam in verschillende bronmappen: beide komen in de uitvoer, geen overschrijving.
- Reis over de jaarwisseling: elk bestand gaat naar het jaar van zijn eigen opnamedatum, maar behoudt de reisnaam.
- Mapnamen met verboden tekens of te lange namen (`/ \ : * ? " < > |`): schoon gemaakt, nooit een foutmelding bij schrijven.
- Gebruiker annuleert halverwege of weigert doelmap-toegang: bronbestanden onaangetast, geen halve map blijft als "klaar" staan.
- Foto zonder gezicht of met meer gezichten (bekend familielid én onbekende): gedrag volgens voorrang, geen vraag voor een gezicht dat al bekend is.

---

## Bestandsstructuur

```
package.json, vite.config.ts, tsconfig.json, index.html
src/types.ts                 gedeelde types
src/metadata/photo.ts        datum+GPS uit foto
src/metadata/video.ts        datum+GPS uit mp4/mov
src/places/lookup.ts         nearestPlace()
src/places/cities.json       gebundelde plaatsen
src/trips/trips.ts           estimateHome(), detectTrips()
src/people/faces.ts          cosine, clusterFaces, matchPerson
src/people/memory.ts         MemoryStore (IndexedDB + export/import)
src/ai/content.ts            ContentLabeler interface + CLIP-implementatie
src/ai/faceModel.ts          FaceDetector interface + implementatie
src/media/frames.ts          stilstaand beeld uit video
src/plan/names.ts            sanitizeName(), uniqueName()
src/plan/plan.ts             buildPlan()
src/pipeline/analyze.ts      analyzeAll() met batches, voortgang, annuleren
src/output/writeFolder.ts    File System Access-schrijver
src/output/writeZip.ts       zip-schrijver
src/ui/*.ts                  schermen: import, mensen-vragen, overzicht, uitvoer
tests/**                     spiegelt src/
```

### Task 1: Project opzetten en gedeelde types

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/types.ts`, `tests/types.test.ts`

**Interfaces:**
- Produces (`src/types.ts`):
  - `type MediaKind = 'photo' | 'video'`
  - `interface Gps { lat: number; lon: number }`
  - `interface MediaItem { id: string; kind: MediaKind; name: string; file: File; takenAt: Date | null; gps: Gps | null }`
  - `interface Place { name: string; region: string; countryCode: string; lat: number; lon: number }`
  - `interface Trip { id: string; label: string; start: Date; end: Date; itemIds: string[] }`
  - `type Relation = 'familie' | 'vriend' | 'nee'`
  - `interface PersonRecord { id: string; embedding: number[]; relation: Relation }`
  - `interface PlanInput { item: MediaItem; tripLabel: string | null; relation: Relation | null; contentLabel: string | null }`
  - `interface PlanEntry { itemId: string; dirs: [string, string]; fileName: string }`

- [ ] **Step 1:** Scaffold Vite + TypeScript + Vitest, `git init`, `.gitignore` (node_modules, dist). Opmerking: deze map is tijdelijk; verplaats het project eerst naar een vaste map.
- [ ] **Step 2:** Schrijf `tests/types.test.ts` met een test `bouwt een MediaItem` die een `MediaItem` met `kind: 'video'` aanmaakt en `item.kind` controleert (bewijst dat de types compileren).
- [ ] **Step 3:** Run `npx vitest run` → PASS en `npx tsc --noEmit` → geen fouten.
- [ ] **Step 4:** Commit `chore: project scaffold and shared types`.

### Task 2: Metadata uit foto en video

**Files:**
- Create: `src/metadata/photo.ts`, `src/metadata/video.ts`
- Test: `tests/metadata/photo.test.ts`, `tests/metadata/video.test.ts` (kleine fixtures in `tests/fixtures/`: een jpg met EXIF-datum+GPS, een jpg zonder EXIF, een mp4 met `mvhd` creatiedatum en `©xyz`-GPS, een mp4 zonder beide)

**Interfaces:**
- Produces: `readPhotoMetadata(file: File): Promise<{ takenAt: Date | null; gps: Gps | null }>` en `readVideoMetadata(file: File): Promise<{ takenAt: Date | null; gps: Gps | null }>`; beide gooien nooit, bij onleesbaar bestand `{ takenAt: null, gps: null }`.

- [ ] **Step 1:** Tests: `foto met EXIF geeft datum en GPS` (exacte waarden uit de fixture), `foto zonder EXIF geeft null/null`, `video met mvhd en ©xyz geeft datum en GPS`, `video zonder metadata geeft null/null`, `corrupt bestand geeft null/null`.
- [ ] **Step 2:** Run → FAIL (modules ontbreken).
- [ ] **Step 3:** Implementeer `readPhotoMetadata` met exifr. Implementeer `readVideoMetadata` met een eigen minimale atom-parser (alleen `moov > mvhd` voor datum, `moov > udta > ©xyz` voor ISO 6709-locatie); lees alleen de eerste/laatste blokken van het bestand, nooit het hele bestand in geheugen.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: metadata for photos and videos`.

### Task 3: Plaats opzoeken (offline)

**Files:**
- Create: `src/places/lookup.ts`, `src/places/cities.json`
- Test: `tests/places/lookup.test.ts`

**Interfaces:**
- Consumes: `Gps`, `Place`.
- Produces: `nearestPlace(gps: Gps, places?: Place[]): Place | null` (`null` als de dichtstbijzijnde plaats verder dan 100 km ligt) en `distanceKm(a: Gps, b: Gps): number` (haversine).

- [ ] **Step 1:** Tests: `Barcelona-coördinaten geven countryCode 'ES'`, `Maastricht-coördinaten geven regio 'Limburg' en 'NL'`, `midden op de oceaan geeft null`, `distanceKm Amsterdam-Parijs ≈ 430 (±10)`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Genereer `cities.json` uit GeoNames `cities15000` (velden: name, region, countryCode, lat, lon; houd het bestand onder ~3 MB) en implementeer `nearestPlace` met een grid-index zodat 10.000 opzoekingen binnen enkele seconden klaar zijn.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: offline place lookup`.

### Task 4: Thuis en reizen herkennen

**Files:**
- Create: `src/trips/trips.ts`
- Test: `tests/trips/trips.test.ts`

**Interfaces:**
- Consumes: `MediaItem`, `Gps`, `distanceKm`, `nearestPlace`.
- Produces: `estimateHome(items: MediaItem[]): Gps | null` (cluster met de meeste items; `null` als geen enkel item GPS heeft) en `detectTrips(items: MediaItem[], home: Gps | null): Trip[]`.
- Regels (mijn keuze, bouwer mag drempels bijstellen): ver van huis = meer dan 50 km; reis = minimaal 2 opeenvolgende kalenderdagen ver van huis (items zonder GPS tussen twee reisitems op dezelfde of aansluitende dag horen bij de reis); label `"Vakantie {land}"` (via `Intl.DisplayNames('nl')`) als het land afwijkt van het thuisland, anders `"Vakantie {regio}"`; twee reizen met dezelfde label in hetzelfde jaar krijgen ` 2` erachter.

- [ ] **Step 1:** Tests: `drie dagen Barcelona wordt Vakantie Spanje`, `één dag ver van huis is geen reis`, `reis binnen eigen land gebruikt regio`, `video zonder GPS tussen Spanje-foto's hoort bij de reis`, `reis over nieuwjaar blijft één reis`, `geen GPS-items geeft lege lijst en home null`, `twee Spanje-reizen in één jaar worden Vakantie Spanje en Vakantie Spanje 2`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer volgens de regels hierboven.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: home and trip detection`.

### Task 5: Gezichtsmatching en geheugen

**Files:**
- Create: `src/people/faces.ts`, `src/people/memory.ts`
- Test: `tests/people/faces.test.ts`, `tests/people/memory.test.ts`

**Interfaces:**
- Consumes: `PersonRecord`, `Relation`.
- Produces:
  - `cosineSimilarity(a: number[], b: number[]): number`
  - `clusterFaces(embeddings: number[][], threshold?: number): number[][]` (lijst van groepen als indexlijsten)
  - `matchPerson(embedding: number[], people: PersonRecord[], threshold?: number): PersonRecord | null`
  - `class MemoryStore { load(): Promise<PersonRecord[]>; save(p: PersonRecord): Promise<void>; setRelation(id: string, r: Relation): Promise<void>; exportJson(): Promise<string>; importJson(json: string): Promise<void> }` (IndexedDB via `idb-keyval`; in tests een in-memory vervanger).

- [ ] **Step 1:** Tests: `dezelfde vector heeft similariteit 1`, `clusterFaces voegt bijna-gelijke vectoren samen en scheidt verschillende`, `matchPerson geeft bekende persoon terug en null bij onbekende`, `setRelation overschrijft het eerdere antwoord`, `export gevolgd door import in leeg geheugen geeft dezelfde personen`, `importJson met ongeldige JSON gooit een duidelijke fout en laat bestaand geheugen intact`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer; standaarddrempels als benoemde constanten bovenaan het bestand.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: face matching and persistent memory`.

### Task 6: Mappenplanner

**Files:**
- Create: `src/plan/names.ts`, `src/plan/plan.ts`
- Test: `tests/plan/names.test.ts`, `tests/plan/plan.test.ts`

**Interfaces:**
- Consumes: `PlanInput`, `PlanEntry`.
- Produces: `sanitizeName(name: string): string` (verwijdert `/ \ : * ? " < > |` en control-tekens, trimt, max 80 tekens, nooit leeg: dan `"Naamloos"`), `uniqueName(name: string, taken: Set<string>): string`, `buildPlan(inputs: PlanInput[]): PlanEntry[]`.
- Regels: prefix `Foto's ` of `Video's ` op beide mapniveaus; jaar uit `takenAt` (anders `Onbekend jaar`); categorie volgens voorrang: `tripLabel` > `Familie` (relation `'familie'`) > `Vrienden` (relation `'vriend'`) > `contentLabel` > `Overig`; unieke bestandsnaam per doelmap.

- [ ] **Step 1:** Tests: `foto uit Spanje 2026 gaat naar [Foto's 2026, Foto's Vakantie Spanje]`, `video van familie zonder reis gaat naar [Video's 2025, Video's Familie]`, `reis wint van familie`, `zonder datum: Foto's Onbekend jaar / Foto's Overig`, `twee bestanden IMG_1.jpg in dezelfde map worden IMG_1.jpg en IMG_1 (2).jpg`, `sanitizeName("Vakantie: Spanje/Portugal?") geeft "Vakantie SpanjePortugal"`, `sanitizeName("") geeft "Naamloos"`, `reis over nieuwjaar: bestand van 31 dec in 2025-map, van 2 jan in 2026-map, zelfde reislabel`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer volgens de regels.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: folder planner`.

### Task 7: AI-onderdelen achter interfaces

**Files:**
- Create: `src/ai/content.ts`, `src/ai/faceModel.ts`, `src/media/frames.ts`
- Test: `tests/ai/content.test.ts`

**Interfaces:**
- Produces:
  - `interface ContentLabeler { label(image: ImageBitmap): Promise<string | null> }` en `createClipLabeler(): ContentLabeler`; vaste Nederlandse labellijst (Strand, Eten, Huisdier, Bergen, Stad, Feest) met minimale zekerheid, anders `null`.
  - `interface FaceDetector { embeddings(image: ImageBitmap): Promise<number[][]> }` en `createFaceDetector(): FaceDetector`.
  - `extractFrames(file: File, count?: number): Promise<ImageBitmap[]>` (standaard 3 beelden gelijk verdeeld over de video).
  - `decodeImage(file: File): Promise<ImageBitmap | null>` (`null` bij niet-decodeerbaar, bijv. HEIC).
- Modellen laden lui bij eerste gebruik en tonen voortgang van het downloaden (eerste keer is groot; daarna uit de browsercache).

- [ ] **Step 1:** Test met nepmodel: `label geeft null onder de zekerheidsdrempel` en `decodeImage geeft null voor een bestand dat niet decodeert`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer de interfaces en de echte modellen; houd de modelkeuze achter de factory-functies zodat ze vervangbaar zijn.
- [ ] **Step 4:** Run → PASS. Handmatige controle (niet geautomatiseerd): één echte strandfoto geeft `Strand`.
- [ ] **Step 5:** Commit `feat: content and face models behind interfaces`.

### Task 8: Analyse-pipeline

**Files:**
- Create: `src/pipeline/analyze.ts`
- Test: `tests/pipeline/analyze.test.ts`

**Interfaces:**
- Consumes: alles uit taken 2–7.
- Produces: `analyzeAll(files: File[], deps: { labeler: ContentLabeler; faces: FaceDetector; memory: MemoryStore }, opts: { batchSize?: number; signal?: AbortSignal; onProgress?: (done: number, total: number) => void }): Promise<AnalysisResult>` met `AnalysisResult { items: MediaItem[]; trips: Trip[]; contentLabels: Map<string, string | null>; faceGroups: { embedding: number[]; itemIds: string[]; known: PersonRecord | null }[] }`.
- Gedrag: bestanden in batches (standaard 25); geen vaste limiet op aantal; bij abort stopt het zonder bestanden te raken en geeft een duidelijke `AbortError`; niet-decodeerbare foto's krijgen alleen metadata-sortering; bekende gezichten leveren geen nieuwe vraag.

- [ ] **Step 1:** Tests met nepmodellen: `verwerkt 100 bestanden in batches en meldt voortgang tot 100/100`, `abort halverwege gooit AbortError en gebruikt de bron niet opnieuw`, `HEIC-nep (decodeImage null) komt toch in het resultaat met contentLabel null`, `bekend gezicht geeft faceGroup met known gevuld`, `bestand zonder gezicht geeft geen faceGroup`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: analysis pipeline`.

### Task 9: Uitvoer naar schijf en zip

**Files:**
- Create: `src/output/writeFolder.ts`, `src/output/writeZip.ts`
- Test: `tests/output/writeZip.test.ts`, `tests/output/writeFolder.test.ts` (nep-directory-handle)

**Interfaces:**
- Consumes: `PlanEntry`, `MediaItem`.
- Produces: `writeToFolder(dir: FileSystemDirectoryHandle, entries: PlanEntry[], files: Map<string, File>, opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void }): Promise<void>`, `writeZips(entries: PlanEntry[], files: Map<string, File>, onProgress?): AsyncGenerator<{ name: string; blob: Blob }>` (één zip per bovenste map, dus per `Foto's {jaar}` / `Video's {jaar}`; bij bestanden boven een veilige grootte per zip een vervolgdeel `deel 2`), `supportsFolderWrite(): boolean`.

- [ ] **Step 1:** Tests: `schrijft elk bestand op zijn pad in de nep-map`, `bestaande bestandsnaam in doelmap wordt niet overschreven maar krijgt (2)`, `zip bevat dezelfde paden als het plan`, `abort laat reeds geschreven bestanden staan en meldt hoeveel er klaar zijn`, `bronbestanden worden alleen gelezen`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer; stream bestanden (nooit alles in geheugen); zip met `fflate`-streaming.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: folder and zip output`.

### Task 10: Interface

**Files:**
- Create: `src/ui/app.ts`, `src/ui/importScreen.ts`, `src/ui/peopleScreen.ts`, `src/ui/overviewScreen.ts`, `src/ui/exportScreen.ts`, `src/main.ts`, `src/style.css`
- Test: `tests/ui/people.test.ts` (logica van de vragenlijst; schermen zelf worden handmatig gecontroleerd)

**Interfaces:**
- Consumes: `analyzeAll`, `buildPlan`, `writeToFolder`, `writeZips`, `MemoryStore`.
- Produces: vier schermen in volgorde: Kiezen (map of slepen; op telefoon fotokiezer) → Analyse met voortgangsbalk en Annuleren → Mensen (één kaart per nieuwe gezichtsgroep: "Ik zie dit gezicht in N foto's. Is dit familie?" met Ja / Nee / Vriend / Overslaan; antwoord wordt direct in `MemoryStore` bewaard) → Overzicht (mappenboom met aantallen, mapnaam hernoemen, bestand verplaatsen naar andere map voor het schrijven) → Uitvoer (doelmap kiezen of zip downloaden, voortgang, melding bij annuleren/weigeren). Apart: knoppen Geheugen exporteren / importeren.
- Logica `nextQuestion(groups: FaceGroup[]): FaceGroup | null` slaat groepen met `known` over.

- [ ] **Step 1:** Test: `nextQuestion slaat bekende groepen over en geeft null als alles bekend is`, `beantwoorden van Ja slaat relation 'familie' op`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer schermen en logica. Nederlandse teksten; foutmeldingen in gewone taal (bijv. "Deze foto kon niet worden gelezen, hij staat in Overig").
- [ ] **Step 4:** Run `npx vitest run` → PASS; start `npm run dev` en doorloop met 20 testfoto's + 2 video's handmatig: kiezen, analyse, één vraag beantwoorden, hernoemen, uitvoer naar een lege map; controleer de boomstructuur en dat de bronmap ongewijzigd is.
- [ ] **Step 5:** Commit `feat: user interface`.

### Task 11: Controle op telefoon, grote verzamelingen en publiceren

**Files:**
- Modify: `README.md` (nieuw), `vite.config.ts` indien nodig voor modelbestanden
- Test: handmatige checklist in `README.md`

- [ ] **Step 1:** Maak 2000 testfoto's (synthetisch, kleine bestanden) en draai de analyse in Chrome; controleer dat de tab niet crasht en het geheugen stabiel blijft (batches).
- [ ] **Step 2:** Open de dev-site op een telefoon (zelfde wifi): kies 30 foto's + 1 video, doorloop alles, download de zip en controleer de mappen.
- [ ] **Step 3:** Controleer HEIC-foto van een iPhone: komt in een map zonder fout.
- [ ] **Step 4:** `npm run build` slaagt en de `dist/` is statisch te hosten.
- [ ] **Step 5:** Publiceren naar een webadres gebeurt alleen na uitdrukkelijke OK van de gebruiker (kiezen van hostingplek, bijv. Claude-artifact of een gratis statische host, is hun beslissing).
- [ ] **Step 6:** Commit `docs: README and verification checklist`.

---

## Zelfcontrole tegen de spec

- Jaar/maand, plaats, vakantie, inhoud, mensen: taken 2–5, 7. (Maand wordt alleen gebruikt als hulp voor reisdetectie, niet als aparte map: mijn keuze, de voorbeeldstructuur kent alleen jaar.)
- Eén map per bestand en voorrang: taak 6. Foto's/video's gescheiden en voorbeeldstructuur: taak 6.
- Geheugen met export/import, per apparaat: taak 5 en 10.
- Computer schrijven naar map, zip als terugval, telefoon: taak 9–11.
- Onbeperkt via batches, nooit alles in geheugen: taken 2, 8, 9, 11.
- Bron nooit aangeraakt: taken 8, 9.
