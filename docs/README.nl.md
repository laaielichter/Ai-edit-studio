# AI Edit Studio

Voorheen Game Trailer Studio. De productnaam is gewijzigd; bestaande projecten,
opslagpaden, `GAME_TRAILER_STUDIO_*`-instellingen en `Start-Game-Trailer-Studio.*`
blijven ongewijzigd werken. CLI en agents accepteren ook een nog draaiende server
met de oude naam. De GitHub-repository is niet hernoemd.

## De app voor Windows en Mac

Een gratis app. Sleep je clips erin en monteer zelf, of zeg tegen de assistent wat je wilt. FFmpeg zit erin, je hoeft verder niets te
installeren. Geen account, geen watermerk, geen abonnement.

- **Windows 10 en 11:** [AI-Edit-Studio-Windows.exe](https://github.com/laaielichter/Ai-edit-studio/releases/latest/download/AI-Edit-Studio-Windows.exe). Zegt Windows “Uw pc is beschermd”, kies dan
  **Meer informatie → Toch uitvoeren**.
- **Mac met Apple-chip (M1 en nieuwer):** [AI-Edit-Studio-Mac-arm64.dmg](https://github.com/laaielichter/Ai-edit-studio/releases/latest/download/AI-Edit-Studio-Mac-arm64.dmg). **Mac met Intel-chip:**
  [AI-Edit-Studio-Mac-x64.dmg](https://github.com/laaielichter/Ai-edit-studio/releases/latest/download/AI-Edit-Studio-Mac-x64.dmg). Sleep hem naar Programma's, open hem één keer en kies daarna
  **Systeeminstellingen → Privacy en beveiliging → Open toch**. macOS 13 of nieuwer.

Die vraag komt doordat de app geen betaald certificaat van Microsoft of Apple heeft. De installers worden op GitHub uit deze broncode
gebouwd, en de controlegetallen staan bij de release.

**De assistent** (💬, of het tabblad Agent) werkt in dezelfde tijdlijn die jij ziet. Hij draait gratis op je computer met Ollama of
LM Studio. Heb je al Claude Code of een sleutel voor Claude, OpenAI of OpenRouter, dan kan dat ook. De editor heeft ze niet nodig. Elk antwoord dat de montage
verandert, maak je met één klik ongedaan. Andere agents op je computer koppel je ook met één klik.

## Director 0.22 — alles gratis

- **Geen betaalde onderdelen, geen sleutel, geen account** — muziek wordt op je eigen computer gemaakt en niets vraagt om geld.
- **Ook je agent kan gratis** — gebruik een model op je eigen computer (Ollama, LM Studio), zie [INTEGRATIONS.md](INTEGRATIONS.md).
- **HDR in 10 bit tot het eind** — ook voor gestabiliseerde shots en montages in montages. Nieuw: HDR10 in 4K voor tv's.
- **Kloppende kleuren** — foto's, telefoonclips en oude opnames krijgen naast elkaar dezelfde kleuren, met elke FFmpeg, en de beelden
  die je agent bekijkt laten de kleuren van de video zien.

## Director 0.20 — montages in montages, HDR erin en eruit

- **Een montage in een montage** — selecteer shots en klik op "Geselecteerde shots nesten": ze worden één clip die je weer kunt openen. Of zet
  een heel ander project erin, zoals één intro voor tien video's. Verander de binnenkant en de volgende render laat het zien.
- **Per formaat opnieuw gekaderd** — in 9:16 houden de shots binnenin hun eigen 9:16-uitsnede.
- **HDR-beeld werkt gewoon** — HLG en HDR10 van telefoon en camera worden een normaal beeld.
- **Exporteren in echt HDR** — 10 bit HLG voor HDR-schermen en YouTube HDR, breed of 9:16. Kleuren, effecten, teksten en logo's blijven
  zoals in de gewone export; alleen de lichte delen van HDR-beelden zijn feller.
- **Maskers die bewegen**, en thumbnails met de kleur en effecten van je montage.

## Director 0.19 — kleur en effecten

De nieuwste versie: 73 tools voor agents (MCP, HTTP/OpenAPI, CLI) en dezelfde functies in de editor. Alles tussen 0.4.1
en 0.12 (Director-modus, monteren via tekst, geanimeerde ondertitels, lange montages, muziek-engine, story-documenten)
staat in de Engelse [README](../README.md) en de [changelog](../CHANGELOG.md).

- **Effectlagen:** 21 effecten op een shot, een stuk of de hele montage, met sterkte die beweegt, en 17 looks. Klappen vallen op de
  beats, de knippen of je markers.
- **Alleen een deel van het beeld:** teken een masker op de monitor, laat het een onderwerp volgen of kies één kleur.
- **Pro-kleur:** hooglichten, schaduwen, curven, acht kleurfamilies en kleurwielen per shot. Bewaar een kleur als .cube-LUT.
- **Vrije lagen en volumepunten:** plaats, draai en beweeg een laag met mengmodi; teken het geluid van een shot harder en zachter.
- **Eerst zien:** de monitor toont alles live, en ‘Exact beeld’ maakt het beeld precies zoals de render.

## Director 0.18 — camerapunten

- **Vrij bewegen en zoomen binnen een shot:** zet punten voor zoom en plek, en de camera glijdt ertussen. Ze blijven kloppen
  na inkorten, splitsen of een andere snelheid, en verborgen gebieden blijven bedekt.

## Director 0.17 — vakwerk

- **Minder galm:** voor een stem in een holle ruimte. Gemeten uit de opname zelf, op deze computer, met dezelfde timing.
- **Vindt de facecam, kaart of score:** wat stilstaat terwijl de game beweegt, komt met één klik bovenop je 9:16-uitsnede.
- **Sneden die lopen:** de controle van de render kijkt ook naar elke snede: kleursprongen, een beeld dat verspringt en
  beweging die omdraait.
- **Meetbeelden:** een golfvorm en een vectorscoop van de monitor, met een lijn voor elke huidskleur.
- **Montagegeheugen, als je wilt:** staat standaard uit. Het leert wat je na een auto-edit steeds aanpast, laat dat zien en
  vergeet het als je dat zegt. Alleen instellingen, alleen op deze computer.
- **Encoders van AMD, Intel en Apple:** op verzoek, en eerst uitgeprobeerd.

## Director 0.16 — bewijs

- **Waarom staat dit shot hier?** Per shot: wie het maakte, welke regel het koos en wat er gemeten is. Op het tabblad Shot.
- **Versies die echt verschillen:** auto-edit maakt op verzoek hooguit twee andere versies (volgorde, tempo of opening),
  naast elkaar gemeten in één tabel. De versie die je bevalt voeg je samen met je montage.
- **Bovenop in 9:16:** toon een facecam, kaart of score nog eens boven of onder de verticale uitsnede. Wat verborgen is
  blijft ook daar verborgen.
- **Elke tekst wordt gecontroleerd:** ook de openingstitel, de eindtitel en het label, en tot 60 ondertitels.

## Director 0.15 — zelf de baas

- **Stoppen en verdergaan** (`studio_queue`): stop een render op elk moment en ga later verder, ook na een crash. Wat klaar
  is blijft bewaard en je ziet hoe lang het nog duurt.
- **Een montage uit een ander programma openen** (`studio_import_timeline`): OTIO, FCPXML, Final Cut Pro XML (Premiere,
  Resolve) en EDL, met een lijst van alles wat niet meekwam. Ook als nieuwe revisie van hetzelfde project.
- **Een onderwerp volgen** (`studio_track_subject`): wijs een gezicht, kenteken of auto één keer aan. Een blur, pixels of een
  blok beweegt mee, of de verticale uitsnede houdt het in beeld. De studio meldt waar hij twijfelt. Hij vergelijkt beeld
  en herkent niemand: kijk het resultaat na als privacy ervan afhangt.
- **Beschermde shots:** druk op **P** en geen enkele tool of agent knipt, verplaatst of verwijdert dat shot.
- **Een kopie samenvoegen** (`studio_merge_edits`): laat een agent iets proberen in een kopie terwijl jij monteert, en haal
  het daarna terug. Bij een conflict kies jij.
- **Knippen op het juiste beeld:** een derde van de knipplekken viel één beeld te laat. In de [benchmark](../BENCHMARKS.md)
  zijn het er nu 0 van de 6197.

## Director 0.14 — kijken en herstellen

- **De eindredactie van de render zelf** (`studio_watch`): een agent kan zijn eigen resultaat niet zien of horen, dus
  kijkt en luistert de studio mee. Elke tekst en een steekproef van de ondertitels worden opnieuw getekend precies
  zoals de render ze tekent, op het formaat van de render, zodat hun echte plek bekend is. Het meldt:
  - tekst en ondertitels die slecht leesbaar zijn tegen het beeld erachter (een gemeten contrastverhouding);
  - tekst en ondertitels onder de knoppen en teksten van TikTok, Reels, Shorts en Stories (bij 9:16), tekst over de
    ondertitels, letters die van het beeld vallen en tekst die te kort in beeld is om te lezen;
  - stiltes in de eindmix en een afgekapt einde;
  - met een transcript: een snede midden in een gesproken woord en een einde midden in een zin.

  Elk probleem heeft een tijd en, waar die bestaat, een oplossing die `safe` of `creative` heet. Alles wat
  `studio_check` meldt zit in hetzelfde antwoord, met één score en cijfer.
- **De herstelronde** (`action:"fix"`): een proefrender, kijken, de oplossingen van die ronde als één revisie,
  opnieuw renderen en kijken, tot er niets meer te herstellen valt (standaard 3 rondes, hooguit 5). Een ronde die de
  score verlaagt wordt teruggedraaid en geen oplossing wordt twee keer geprobeerd. Aan het eind: de eindrender, een
  voor/na-overzicht en de `studio_restore`-aanroep die de hele ronde ongedaan maakt. `dryRun:true` toont eerst het plan.
- **Veilig is veilig:** uit zichzelf haalt de ronde geen beeld weg behalve gemeten stilte, verschuift niets en verzet
  geen snede, behalve uit een gesproken woord of om de laatste zin af te laten maken; een tekst of de ondertitels mag
  hij verplaatsen, op een vlak zetten of langer laten staan. Knippen op de beat, een shot om een andere reden
  verwijderen of inkorten, een uitfade, of een stilte knippen waar een voice-over, een latere tekst of laag, of een
  ander shot van hetzelfde materiaal van afhangt, zijn `creative`: alleen met `apply:"all"`.
- **In de editor en de terminal:** het tabblad Check heeft **Bekijk de render** (*Bekijk de laatste render*, met per
  probleem *Ga naar* en een herstelknop, en *Bekijk en herstel*); `node cli.mjs studio watch --action fix --wait`
  volgt de ronde.
- **Grenzen:** metingen, geen smaak. Hooguit 60 ondertitelregels per render, gelijk verdeeld; voor Shorts en Stories geldt een algemeen veilig vlak in het midden, niet
  de echte knoppen van de app. Handleiding (Engels): [WATCH.md](WATCH.md).

## Director 0.13 — retakes, piep, split screen, green screen en een eindcontrole

- **Retakes** (`studio_retakes`): herhaalde takes, valse starts en haperingen worden in het transcript gevonden en in
  één stap verwijderd; de laatste take blijft staan (of de eerste). Met `dryRun` zie je eerst de lijst.
- **Woorden wegpiepen** (`studio_censor`): woorden uit een ingebouwde lijst (Engels, Nederlands) of je eigen lijst
  krijgen een piep of worden gedempt, en staan met sterretjes in ingebrande ondertitels, SRT/VTT en publicatieteksten.
- **Deel van het beeld verbergen** (`studio_redact`): een gezicht, kenteken of naam vervagen, pixelen of afdekken
  voor een deel van de montage. In de editor sleep je het vlak in de monitor. Het vlak staat vast in beeld (geen volgen).
- **Split screen en green screen:** een laag kan de linker-, rechter-, boven- of onderhelft van het beeld vullen, of
  zijn groene of blauwe achtergrond kwijtraken; de monitor toont dat live.
- **Geluid als golfvorm:** een audiogram voor podcasts en spraakfragmenten, in je accentkleur (tabblad Audio).
- **Eindcontrole** (`studio_check`): één controle vóór oplevering. De montagereview, de gemeten render en de regels
  van een platform (TikTok, Reels, Shorts, story, feed, YouTube, X, LinkedIn, WhatsApp, podcast: lengte, beeldverhouding,
  bestandsgrootte, luidheid) geven `pass`, een cijfer van AAA tot C en per probleem een oplossing.
- **Voor en na de render:** `studio_estimate` voorspelt rendertijd, bestandsgrootte en schijfruimte per formaat;
  `studio_convert` maakt een GIF, geanimeerde WebP, MP3, M4A, WAV of posterbeeld van een render.
- **Kant-en-klare video terug naar shots** (`studio_scenes`): knipt een al gemonteerde video op de gemeten scènewissels.
- **Sjablonen met variabelen:** `{{naam}}` in een story, een lijst van maximaal 25 rijen, één video per rij.
  **Vertaalde ondertitels** (`studio_localize`) komen in een kopie van het project, vervangen of tweetalig.
- **Waarden buiten het bereik worden geweigerd of gemeld** in plaats van stil vervangen: een overgang langer dan de
  helft van het kortste buurshot, een opmerking na het einde van de montage, muziekdrops buiten de muziek, een
  camera die twee keer in de lijst staat.
- **Voor agents:** antwoorden bevatten een korte projectsamenvatting in plaats van het hele project,
  `AI_EDIT_STUDIO_TOOLS=core` geeft een korte MCP-toollijst, en leesacties wachten niet meer achter een lange `studio_wait`.

Het npm-pakket kan een release achterlopen op GitHub: `npm view ai-edit-studio version` laat zien wat npm levert. De
[nieuwste release](https://github.com/laaielichter/Ai-edit-studio/releases/latest) en een checkout van de broncode zijn altijd actueel.

## Director 0.4.1 — van socials tot vlogs en korte films

Bovenop 0.4 (hieronder), dezelfde lokale engine:

- **Langere montages:** tot 20 minuten, 200 shots en 24 bronnen (bronnen tot 2 uur). Voor vlogs,
  devlogs en korte films naast trailers en socials. De WhatsApp-versie blijft ≤ 16 MiB, dus alleen voor korte cuts.
- **Overgangen per shot:** dissolve, door zwart/wit, wipes, schuiven, cirkel, pixels, radiaal (FFmpeg xfade + acrossfade).
  Een overgang overlapt met het vorige shot en maakt de montage zoveel korter; de tijdlijn toont de overlap als marker.
- **Kleur en beeld per shot:** helderheid, contrast, verzadiging, kleurtemperatuur, verscherpen, ruisonderdrukking —
  live benaderd in de monitor, exact in de render. "Kopieer naar alle shots" voor één look.
- **Tekst in beeld:** titelkaarten, lower thirds, grote social-tekst en notities op montagetijd, met in/uit-fade.
  Apart van ondertitels (brontijd). Eigen T-spoor op de tijdlijn.
- **Stilstaande beelden als bron:** PNG/JPG/WebP (60 s virtueel), met uitsnede, zoom en overgangen; het voorstel
  laat ze met rust, jij of je agent plaatst ze.
- **Elke agent kan aansluiten:** naast MCP en CLI nu `GET /api/agent/tools`, `POST /api/agent/call`,
  `POST /api/agent/tools/{naam}` en `GET /api/openapi.json` (OpenAPI 3.1 uit dezelfde schema's).
  Stuur `X-Studio-Client: <naam>` en de editor toont die naam bij elke revisie. Zie [AGENTS.md](../AGENTS.md) (Engels).
- **Project dupliceren** (`studio_duplicate`) voor A/B-versies of een verticale cut naast de master.
- Twintig agent-tools; nieuwe operaties `add_text`, `update_text`, `remove_text`; `set` accepteert overgangen en kleur.

## Director 0.4 — echte tijdlijn, live meemonterende agent

Nieuwe editor (`/`), dezelfde lokale engine. Bestaande projecten openen gewoon; clips krijgen
automatisch een stabiel id. De oude opnameconsole blijft op `/legacy.html`.

**Voor editors**
- Tijdlijn met sporen voor beeld (filmstrip-thumbnails), geluid (waveform), muziek (beatgrid),
  ondertitels en markers. Zoom, passend maken, snappen op knippen/markers/beats.
- Slepen om te verplaatsen, randen slepen voor ripple-trim, Alt+slepen voor slip, mes-gereedschap.
- Sneltoetsen zoals in een NLE: Spatie, J/K/L, I/O, S (knip), Q/W (trim tot kop), Delete (ripple),
  Alt+←/→ (verplaats), M (marker), N (snap), Ctrl+Z/Shift+Z, Ctrl+S, Ctrl+Enter (preview), `?` voor alles.
- Bronmonitor met in/uit-punten; gebruikte stukken zijn gearceerd. Invoegen bij kop (`,`) of achteraan (`.`).
- Live voorvertoning: twee-video-afspeler voor strakke knippen, muziek en voice-over spelen mee,
  look/fades/titel/ondertitels als benadering, 9:16/1:1/4:5-weergave met vervaagde achtergrond.
- Shot-inspector met focuspunt-kiezer die de uitsnede per formaat toont.
- Live kwaliteitscheck (score, hook, jump cuts, flitsshots, zwart beeld, leessnelheid, off-beat) met één-klik-fixes.
- Beat-detectie en "snap knippen op beat"; muziek-startpunt; drie ondertitelstijlen en posities.
- Zes sjablonen (Shorts-hook, gametrailer, YouTube-teaser, devlog, cinematic, feedpost), ook bij het aanmaken.
- Revisiegeschiedenis met auteur, "wat veranderde?" en niet-destructief terugzetten.

**Voor agents** (MCP + CLI + HTTP, 20 tools — zie [agenthandleiding](../AGENT-GUIDE.md))
- `studio_edit`: atomische edit-operaties (split, ripple delete, move, trim, slip, insert, beat_sync, …)
  op stabiele clip-ids, met `dryRun`. Geen hele cliplijst meer opnieuw sturen.
- `studio_timeline` (leesbaar overzicht met energie/loudness/ruimte), `studio_storyboard` (contactsheet als beeld),
  `studio_review` (issues met machine-toepasbare fixes), `studio_highlights`, `studio_beats`,
  `studio_history` / `studio_diff` / `studio_restore`.
- Agentwijzigingen verschijnen live in de open editor met naam en samenvatting. Heeft de editor
  niet-opgeslagen werk, dan kiest de gebruiker; er gaat nooit iets verloren.
- Tabblad **Agent** geeft kant-en-klare configuratie voor Claude Code, MCP-json en terminal.

**Eerlijke grenzen** blijven gelden: geen spraakherkenning, geen gezichtsvolgen, geen generatieve video.
Energie, hook en highlights zijn metingen van beweging, geluid en scènewissels — geen verhaalbegrip.
De browser-voorvertoning benadert look en tekst; de FFmpeg-render is leidend. Bronformaten die de
browser niet afspeelt, kun je nog steeds monteren; bekijk dan de gerenderde preview.
Zie de [changelog](../CHANGELOG.md).

## Director 0.3 — voor editors, creators en hun agents

Eén lokale montagekern, drie ingangen: browsereditor, JSON-CLI en MCP-stdio.
Bouwt verder op de bestaande engine; bestaande projecten blijven bruikbaar.
Voor korte trailers, YouTube-teasers, TikTok/Reels/Shorts en sociale posts.
**Bèta, geen bewezen marktleider of complete vervanger voor een professionele NLE.**

- Montage: splitsen bij de cursor, ongebruikte footage toevoegen, undo/redo,
  bronmontage afspelen, snelheid 0,5–2× en volume per fragment.
- Controle: optionele ononderbroken finale; stiltevoorstellen worden niet
  automatisch opgeslagen; revisiecontrole voorkomt verloren agent/editor-wijzigingen.
- Afwerking: vier instelbare looks, belichting, fades, laagfilter en muziekducking.
  Per-fragmentvolume wordt ná normalisatie toegepast, dus dempen blijft dempen.
- Beeldregie per shot: expliciete uitsnede, statisch focuspunt, zoom 1–2× en
  horizontaal spiegelen. Standaard blijft volledig beeld behouden.
- Audio: losse voice-over met brontrim, startpunt in montage en eigen volume;
  geen ongewenste loop. Links/rechts naar beide oren of mono voor fout opgenomen kanalen.
- Ondertitels: lokale SRT-import, timingcorrectie en automatische herberekening
  bij knippen, volgordewisseling en snelheid. Ingebrand plus losse SRT bij export.
  Geen ingebouwde spraakherkenning: lever eigen transcript/ondertitels aan.
- Hergebruik: één bewaarde look/merk/mix/exportstijl en herstelbare browserconcepten.
- Exports: 1080p, 1440p, 4K, 9:16, 1:1, 4:5 en kleine deelversie. Sociale formaten
  behouden de hele scène tegen een vervaagde achtergrond; geen blinde middencrop.
- Agents: tien tools, echte bronframes als beeldbewijs, gedeelde daemon, JSON-schema's
  en expliciete fouten. Geen modelabonnement of API-key nodig voor de engine.
  Agents kunnen ook frames van een afgeronde export opvragen om hun crop/grade/tekst te beoordelen.

```powershell
node cli.mjs studio schema
node cli.mjs studio list
node cli.mjs studio create --request create.json
node cli.mjs studio get --project PROJECT_UUID
node mcp.mjs
```

De laatste opdracht is een MCP-stdio-server, geen interactieve shell. Een MCP-client
start die als subprocess. Zie [agenthandleiding](../AGENT-GUIDE.md) voor configuratie,
een volledige workflow en een kopieerbare vibe-editopdracht.

**Kwaliteitsgrens (0.3; sinds 0.4.1: 20 minuten, 200 shots, 24 bronnen van maximaal 2 uur):** destijds 120 seconden montage, 48 clips, 12 bronnen van maximaal
één uur. SDR/H.264-uitvoer, of HDR (HLG, 10 bit HEVC) met de software-encoder. Upscaling is Lanczos, geen AI-detailreconstructie.
Langere YouTube-afleveringen, semantische highlightselectie, automatische spraakherkenning,
gezichtsvolgen en publicatie naar platforms zijn nog niet geïmplementeerd.
Een cloudagent kan toolresultaten/gevraagde previewframes ontvangen; zie [privacy](../PRIVACY.md).

De onderstaande 0.2-instructies blijven geldig. Bij een nog draaiende oudere server:
wacht tot actieve renders klaar zijn en herstart Studio. De agentinterface meldt dit
als `RESTART_REQUIRED` en sluit geen werktaak automatisch af.

## Bèta 0.2 — montagevoorstel vóór de eindrender

Lokale Windows-bèta voor indie-gamebouwers. De nieuwe interface biedt een
chronologische vluchtmontage met langere shots en een kortere actiemontage.
Fragmenten zijn te bekijken, in te korten, te verplaatsen, te verwijderen en
naar een andere gekoppelde bron te verwijzen. Projectinstellingen worden lokaal
bewaard; een render start pas wanneer je daar zelf voor kiest.

Dubbelklik `Start-Game-Trailer-Studio.vbs` voor een verborgen serverstart of
gebruik `npm start` met Node 20+. De standaard-URL is nu
http://127.0.0.1:32146/ ; de eerdere 32145-voorbeelden hieronder zijn historisch.
De oorspronkelijke opnameconsole blijft bereikbaar via `/legacy.html`.
Alle bestaande CLI-capture-/montagecommando's blijven beschikbaar; de standaard
poort is eveneens 32146. `GAME_TRAILER_STUDIO_PORT` kan een andere poort kiezen.

### Gebruik

1. Nieuw project: kies/sleep video's of koppel absolute lokale bestandspaden.
   Slepen importeert een werkkopie op de werkdatadrive; paden koppelen zonder kopie.
2. Kies actie of vlucht, doelduur en eventueel begin/einde om over te slaan.
3. Maak het voorstel, bewerk fragmenten en bewaar de wijzigingen.
4. Voeg titel, label, eindtekst, PNG/JPG-logo en toegestane muziek toe.
5. Regel de audiobalans. Bronnen worden vóór de regelaars genormaliseerd;
   dempen blijft echt dempen. Daarna worden pieken begrensd.
6. Bekijk een gerenderde preview en maak vervolgens het promotiepakket.

Exports: 1920x1080/60 breedbeeld, 1080x1920/30 verticaal met de volledige scène
op een vervaagde achtergrond, en 1280x720/30 delen met een gecontroleerde
16-MiB-limiet. De kleine versie gebruikt maximaal 2,4 Mbit/s video. Alle MP4's
worden volledig op video én audio gedecodeerd vóór ze als resultaat verschijnen.
Kleine doelduur of weinig bronbeelden worden niet aangevuld met herhaalde beelden.

### Opslag en andere pc's

Standaard komen projecten en renders in de map die je in de installer koos, anders in
`Documenten\AI Edit Studio` (Windows) of `.studio-data` naast de app (macOS/Linux). Een andere map kiezen:

```powershell
./Start-Game-Trailer-Studio.ps1 -DataRoot 'D:\Game-Trailer-Studio'
```

Voor handmatig starten met Node: stel `GAME_TRAILER_STUDIO_DATA_ROOT` in op de
gekozen absolute map.
FFmpeg en ffprobe worden gezocht in PATH, in tools/ffmpeg/bin onder de app/data-
map of via `FFMPEG_PATH`/`FFPROBE_PATH`. De huidige publieke distributie/installer
is nog niet gereed: Node 20+ en een geschikte FFmpeg-build moeten apart bestaan.
Deze implementatie is getest met FFmpeg 9.0.1; willekeurige oudere builds zijn
niet als compatibel gevalideerd.

### Grenzen en bewijs

Maximaal 12 bronnen, één uur per bron, 120 s per montage en 48 fragmenten.
HDR-invoer (HLG en HDR10) wordt omgezet naar SDR, of blijft HDR in een HDR-export; Dolby Vision profiel 5 wordt geweigerd. Sommige
bronformaten spelen niet rechtstreeks in de browser, maar een MP4-preview wel.
De planner gebruikt meetbare beeld-/audiosignalen, geen semantisch AI-begrip van
wat in de game belangrijk is. Bekijk en corrigeer dus zelf de selectie.

`node --test` voert de unit-tests uit. `tools/verify-ui.mjs` toetst de eigen app
in een tijdelijk, geïsoleerd browserprofiel. `tools/verify-beta.mjs` test de lokale
API en een echte render met korte audio, muziek, logo en byte-rangeverzoeken.
Tests maken uitsluitend eigen output; resultaten komen niet automatisch in Git.

Zie [privacy](../PRIVACY.md) en [dependency-/publicatiegrens](../THIRD-PARTY-NOTICES.md).

## Historische 0.1-engine en CLI

AI Edit Studio is een lokale Windows-tool die gameplay opneemt per gekozen proces en automatisch de sterkste momenten tot een trailer monteert. De bronbeelden worden alleen gelezen. Grote opnames, analysebestanden, previews en renders blijven in de datamap (zie *Opslag en andere pc's*).

## Starten

Dubbelklik op `Start-Game-Trailer-Studio.cmd`. De lokale server bindt uitsluitend aan `127.0.0.1:32145` en opent de Nederlandstalige interface. Er worden geen beelden naar een cloudservice gestuurd.

Vanaf Codex of een terminal kan dezelfde engine worden aangestuurd met Node.js (24 of nieuwer):

```powershell
node .\cli.mjs doctor
node .\cli.mjs processes bf6 --json
node .\cli.mjs capture start --process bf6.exe --project BF6 --fps 120
node .\cli.mjs capture status
node .\cli.mjs capture stop
```

Een procesnaam moet naar precies één zichtbaar venster verwijzen. Bij meerdere resultaten gebruik je de PID uit `processes`. Een opname wordt als MKV afgerond; daarna kan de laatste opname direct worden gemonteerd:

```powershell
node .\cli.mjs from-last-capture --project BF6 --style air-combat --duration 60 --title 'Air Superiority' --output 'D:\AI-Edit-Studio\exports\bf6-air.mp4'
```

Of monteer bestaande footage:

```powershell
node .\cli.mjs run --input 'D:\Captures\BF6' --project BF6 --style action --duration 60 --output 'D:\AI-Edit-Studio\exports\bf6-trailer.mp4'
```

Met `--no-preview` wordt de snelle 720p-proefversie overgeslagen. Zonder `--output` gebruikt de engine een unieke jobmap in de datamap. Uitvoer wordt nooit stil overschreven. Een volledige decodecontrole moet slagen voordat een trailer als gereed wordt gepubliceerd.

## Opnamegedrag

- Alleen het expliciet gekozen zichtbare procesvenster wordt opgenomen; nooit automatisch het hele bureaublad.
- Gebruik bij voorkeur randloos venster (`borderless windowed`). FFmpeg-windowcapture kan bij exclusief volledig scherm, geminimaliseerde vensters en sommige hardware-overlays een zwart of stilstaand beeld geven.
- De ingebouwde FFmpeg-backend neemt standaard video zonder systeemaudio op. Een ondersteund DirectShow-audioapparaat kan via `--audio-device` worden opgegeven. Voor betrouwbare game- en applicatie-audio is OBS Game Capture de aanbevolen toekomstige backend; OBS wordt door deze tool niet ongemerkt geïnstalleerd.
- Opnames kunnen namen, chatberichten of notificaties uit het gekozen spelvenster bevatten. Bekijk een trailer altijd voordat je hem deelt.

## Automatische selectie

De analyzer meet per bron scèneovergangen, beeldbeweging, audiodynamiek, zwarte stukken en bronkwaliteit. De planner kiest unieke, niet-overlappende fragmenten en dupliceert geen footage om een doelduur kunstmatig te vullen. Beschikbare stijlen zijn `action`, `cinematic`, `gameplay`, `showcase` en `air-combat`.

## Bescherming van projecten

AI Edit Studio scant alleen het pad dat je expliciet als footage opgeeft. Het zoekt niet automatisch in projectmappen. Daardoor worden andere projecten, modellen, renders en ontwikkelwerk niet als footage gebruikt of gewijzigd.

## Ontwikkelcontrole

```powershell
node --test
```

FFmpeg wordt gezocht in PATH, in `tools/ffmpeg/bin` onder de app- of datamap, of via `FFMPEG_PATH`/`FFPROBE_PATH`.
