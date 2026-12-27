# Live-TV-spelarens nya kontroller: design

Datum: 2026-12-27. Underlag: handoffen i `/Users/jerry/Local Sites/Moviefinder/Lumio-live-tv-handoff/` (`HANDOFF.md`, `tokens.css`, `timeline.ts`, `ikoner/`, `screenshots/`, `kallfiler/`). Den här filen säger hur handoffen förs in i pluginet och var vi avviker från den. Där den här filen tiger gäller handoffen.

## Varför

Dagens spelare har vuxit rad för rad: programlinje, cachelinje, knapprad, föregående/nästa-kort och kanalrad ligger staplade över bilden. På TV är texten 14–17 px i en scen på 1920 px, under appens godkända TV-skala. En testare (Arjun, Fire TV 720p) kunde inte läsa kanalerna i raden och hade svårt att zappa. Handoffen löser det genom att visa en sak på ett ställe och en lista åt gången.

## Mål

- Samma uppbyggnad som handoffen på TV, desktop, mobil stående och mobil liggande, i en och samma omgång. TV byggs först.
- En tidslinje i stället för två linjer.
- På TV: upp/ned zappar med zappkort, vänster/höger hoppar 30 s, OK visar kontrollerna. Allt nås med pilar, OK och Back.
- Minsta text på TV 23 px, knappar 80 px.
- Glas på paneler och knapprad (se Glas nedan).
- Inget som spelaren kan i dag försvinner utan att det står här.

## Inte mål

- Multiview inne i spelaren. Handoffen kallar den själv ett förslag. Dagens multiview-vy står kvar och nås som i dag (se Öppen fråga 1).
- Gruppering av regionala dubbletter (SVT 1 i många regioner).
- Ny motorlogik: tidsförskjutning, källbyte och inspelning fungerar som i dag. Bara det som visas och hur det styrs byggs om.
- Nunito Sans. Appens typsnitt gäller.

## Det får inte bli

- Fokus som försvinner på TV, till exempel när Go live läggs in eller tas bort.
- Text som inte går att läsa på helvit bild.
- Ett läge där fjärrens pilar gör två saker samtidigt (zappar och flyttar fokus).
- En ny spelare som är trögare än dagens på Mi Box.

## Vägar som övervägdes

1. **Ny krom bredvid den gamla, byte när den är klar (vald).** Nya filer för TV/desktop och för mobil; den gamla kromen ligger kvar orörd tills den nya klarar hela listan under "Klart när", sedan tas den bort i samma släpp. Motorn (`live-tv-player.tsx`) lämnar samma props som i dag, utökade där det behövs. Fördel: appen går att köra hela vägen, och gamla tester kan jämföras mot nya. Kostnad: två kromer i trädet under bygget.
2. **Bygga om dagens filer på plats.** Mindre kod i trädet, men varje steg lämnar spelaren halvfärdig och de 30 testerna för dagens krom går sönder direkt i stället för att ersättas ordnat.
3. **Bara lyfta måtten på TV och behålla raderna.** Löser läsbarheten men inte zappningen, tidslinjen eller raderna över bilden. Förkastad: det är inte handoffen.

Ingen inställning för att byta tillbaka till den gamla spelaren (mitt val; säg till om du vill ha en).

## Uppbyggnad

Nya filer under `plugins/live-tv/runtime/tv/player2/`:

| Fil | Ansvar |
|---|---|
| `tokens.ts` | `tokens.css` översatt till TS-objekt per yta (tv, desktop, phone, phoneLandscape). Pluginet ritar med inline-stilar, inte CSS-klasser. |
| `timeline-model.ts` | `timeline.ts` ur handoffen, anpassad (se Tidslinjen). Rena funktioner. |
| `title-clean.ts` | Städning av titlar och kanalnamn (se Data). Rena funktioner. |
| `icons.tsx` | De 22 ikonerna ur `ikoner/` som komponenter som ärver textfärgen. |
| `use-player-mode.ts` | TV:ns lägesmaskin och tangenthantering. |
| `timeline.tsx` | Tidslinjen, delad av alla ytor. |
| `title-block.tsx`, `control-row.tsx`, `next-block.tsx`, `zap-card.tsx` | Delarna i grundvyn. |
| `side-panel.tsx` | Panelen med flikarna Channels, Matches, Sources. |
| `guide-sheet.tsx` | Tablån underifrån. |
| `chrome-tv.tsx`, `chrome-desktop.tsx`, `chrome-phone.tsx` | Sätter ihop delarna per yta. Mobilen har stående och liggande i samma fil som i dag. |

`PlayerAvPanel` (ljud och undertexter) behålls och får ny form, inte ny logik. `player-sport.tsx` behåller sina rena hjälpare; dess låda och remsa ersätts av fliken Matches.

Vilken krom som ritas väljs som i dag: `useTvMode()` skiljer TV från desktop, `tv.phone` och orienteringen skiljer mobilens två lägen.

**Skala.** Spelaren ligger i en portal på `body`, som på TV är en scen på 1920 × 1080. Handoffens TV-mått används därför som de står. `playerScale` (1,4×) används inte i den nya kromen. Byggaren mäter en knapp på Mi Boxen innan resten byggs, så att antagandet håller.

**TV-skalans tvångsregler.** `tv-type-scale.ts` skriver över storlekar med `!important` för bland annat `data-testid^=tab-` och fasta högerpaneler. Den nya kromen får inte ge sina flikar testid som börjar på `tab-`, och inga nya `[style*=]`-väljare läggs till.

## Glas

Jerry valde: glas på paneler och knapprad, täckande rader i fokus.

- **Panel, tablå, zappkort, Next-ruta, bubblor, knappar i vila:** glas.
- **Raden i fokus:** täckande vit (`--focus`), mörk text.
- **Raden som spelas eller är på:** täckande mörkblå (`--selected`) som i handoffen. Mitt val: det är handoffens nya färg och bär regel 3 (vitt = fokus, mörkblått = spelas). Säg till om den ska följa temats accent i stället.
- **Desktop och mobil:** mörk genomskinlig yta med oskärpa mot bilden (`backdrop-filter`), kant `--line-edge`.
- **TV:** ritat glas utan oskärpa, samma yta som hållmenyn (`TV.glass`, `rgba(58,59,66,0.96)`), ljus överkant och mjuk skugga. Oskärpa över videolagret är det dyra fallet på svaga boxar. Byggaren mäter en panel med och utan oskärpa på Mi Boxen; är skillnaden inte märkbar används oskärpa även på TV.
- Toning bakom spelarkontrollerna behålls som i handoffen (regel 6). Krav: all text läsbar på helvit bild.

### Ändrat efter förhandsvisningen på Mi Boxen (Jerry 2026-12-27)

Det här ersätter punkterna ovan där de säger annat:

- **Glaset på TV är mörkt med oskärpa** (`rgba(4,6,10,.76)`, `blur(28px) saturate(1.25)`), inte det gråa ritade glaset. Om oskärpan ger hack när paneler öppnas är inte uppmätt.
- **Fokus är ljust glas utan ring** (`rgba(252,252,255,.22)`), inte vit fyllning. Det gäller knappar, rader, flikar och tablåns kanalrad. Mörkblått för det som spelas står kvar.
- **Zappkortet ritas i 70 %**, med större text på raderna ovanför och under (44/38 px i kortets mått).
- **Titeln i titelblocket är 48 px**, inte 60.
- **Vänster/höger på en rad i panelen byter flik direkt.** På en matchrad ligger multiviewknappen emellan.
- **Knapparna i raden är 64 px höga** med 30 px ikon och 21 px halvfet text, inte 80/40/28 extra fet.
- **Ljud av och Påminn mig ligger sist i knappraden.** Handoffens TV-rad saknar dem; de saknades direkt. Påminnelseknappen gäller nästa program och säger vilket.
- **Appens vänsterställda toppmeny flyttas förbi rälsen** i Live TV:s film- och serievy.

## Tidslinjen

`timeline-model.ts` följer handoffens `timeline.ts` med de här avvikelserna, som alla beror på hur motorerna fungerar:

| Handoffen | Här | Varför |
|---|---|---|
| Under 2 s efter räknas som live | Toleransen är motorns egen (`slackS`: 3 s i mpv, 8 s för HLS på Android) | På Android ligger spelaren normalt flera sekunder efter fönstrets slut och skulle annars alltid visas som efter. |
| Cache finns alltid | Utan cache (tidsförskjutning av, webbmotorn, före första cacherapporten) visas programmet med rött live-streck, utan spolning. ±30 och pilhopp är avstängda och säger det med en kort rad. | Det finns inget att spola i. |
| Paus ökar avståndet | Bara med cache. Utan cache laddas kanalen om till live vid Spela, som i dag. | Motorn har inget att fortsätta från. |
| `bufferStart` är ett klockslag | Räknas som nu minus cachens längd, förankrat så att det inte hoppar när Android rapporterar var 15:e sekund. | Motorns tider är relativa. |
| Go live | Söker till live och startar uppspelningen om den var pausad. | Handoffens regel; i dag söker den bara. |
| – | Första spolningen på Android kan ta upp till cirka 10 s (byte från relä till spellista): linjen visar ett väntläge. | Finns redan i motorn. |

Klockan: kromen har en egen sekundklocka medan den syns; modellens klocka tickar en gång i minuten.

## TV: lägen och fjärr

Lägen: `off`, `zap`, `controls`, `timeline`, `panel` (med flik), `guide`, `av`. Tabellen i handoffen ("Fjärrkontrollen") gäller, med de här tilläggen:

- **Back med inget öppet** stänger spelaren, som i dag.
- **Kromen tar alla fjärrtangenter själv på TV, i alla lägen,** och ritar fokus ur sitt eget tillstånd (en ren reducerare, som prototypen). Appens fokusmotor flyttar ingenting i spelaren. Skälet: fokus kan då inte försvinna när knappar läggs in eller tas bort, och pilarna gör aldrig två saker. Desktop och mobil styrs med pekare som vanligt.
- **Hållen pil:** upp/ned bläddrar i zappkortet, kanalen byts först 0,8 s efter senaste tryck. Vänster/höger hoppar högst ett steg per 250 ms.
- **Egna hållkommandon på pilarna** (inställningen Remote) har företräde som i dag.
- **CH upp/ned** zappar från alla lägen och stänger det som är öppet.
- **Zappkortet står tillbaka** när PIN-rutan för en låst kanal öppnas.
- **Håll OK på Paus** öppnar dagens glasmeny. Den behåller det som saknar plats i handoffens knapprad: kanalinfo, favorit, statistik, skärm av, multiview. Inställningen som döljer menyposter gäller som förut.
- **Siffrorna** zappar via skalets sifferbubbla som i dag.
- Fokus adresseras på knappens id, aldrig dess plats i raden.

Inställningen "Föregående/nästa i infofältet" (`infoNeighbours`) tas bort ur inställningarna: korten finns inte längre.

## Paneler och knappar

**Knappraden** följer handoffen per yta. Det som finns i dag och saknas i handoffen:

| I dag | Vart det tar vägen |
|---|---|
| Kanalnummer | Före kanalnamnet i titelblocket (`6 · ABN`). |
| Favorithjärta | TV: hållmenyn. Desktop och mobil: hjärta i kanalraden i fliken Channels och i titelblocket på mobilen. |
| Volym på TV | Tas bort ur raden (handoffen har ingen); TV:ns egen volym gäller. Ljud av/på flyttar till hållmenyn. |
| Repris-/spoilermärke, måloverlay, PiP | Oförändrade, ritas ovanpå som i dag. |
| Plus-lås på inspelning, inspelningsfel | Knappen visar låset som i dag; felraden visas vid titelblocket. |
| "Använd för alla kanaler" i ljudpanelen | Behålls som sista rad. |
| Sportremsa/sportkolumn (`sport.view`) | Tas bort: matcherna finns i fliken Matches. Inställningen tas bort. |

**Sömntimern** behåller dagens lägen (av, 15, 30, 60, 90, 120, programslut) och **bildformatet** dagens lista (Auto, Fill, 16:9, 4:3, 2.35:1). Handoffens kortare listor skulle ta bort val som finns och göra sparade val ogiltiga.

**Tiden tills kontrollerna göms** är Live TV:s egen inställning, som i dag.

**Sources.** Knappen `FHD 1/4` och fliken visas när kanalen har fler än en känd källa. Källorna är i dag matchens källor plus reservkandidaterna i samma lista; de lämnas ut från `useStreamFallback` till kromen. Sökningen över andra spellistor fyller på när den är klar. Har appen själv bytt källa visar knappen vilken den står på. En enda källa: bara kvalitetsmärket, ingen knapp.

**Matches.** Knappen visar antalet livematcher när sportdata finns, annars bara pokalen. Fliken visar en tom rad när inget är live. Multiview-knappen på raden markerar som i dag och öppnar dagens multiview-vy.

**Channels.** Samma urval som dagens rad (`favouriteRowChannels`: favoriter först, sedan ett fönster runt kanalen). Listan fönstras; den kan vara tiotusentals rader.

**Tablån** följer handoffen. Mobilen får tablån inne i spelaren i stället för att lämna den.

**Next** ligger nere till höger. På desktop och mobil går den att trycka på för påminnelse; på TV sätts påminnelser i tablån.

**Mobil liggande** får låsknappen ur handoffen.

## Data

`title-clean.ts`, rena funktioner med tester för varje rad i handoffens tabell:

- `cleanProgrammeTitle(title)` → `{ title, kind }` (`Premier League : Coventry - Chelsea` → `Coventry – Chelsea` + `Premier League`).
- `cleanEventChannel(name)` → `{ title, time }` för `NEXT | … | …`-kanaler.
- `cleanChannelName(name)` → `{ name, quality }` (`V Sport Premium FHD SE` → `V Sport Premium` + `FHD`); bygger på `qualityFromName`.
- `splitEpisode(description)` → `{ episode, description }`.

Går något inte att tolka lämnas originalet tillbaka. `displayTitle` (upphöjda märken) körs som förut.

## Texter

Nya texter får nycklar i `tv-strings.ts` på engelska, svenska, tyska, franska och spanska. Befintliga nycklar återanvänds där de finns (`goLive`, `remindMe`, `reminderSet`, `avSavedHere`).

## Tester

- Nya rena moduler (`timeline-model`, `title-clean`, lägesmaskinen) testas för sig, test först.
- Kromens tester skrivs nya per yta mot listan "Klart när". De gamla kromtesterna tas bort tillsammans med den gamla kromen; logiktester (tidsförskjutning, sömntimer, inspelning, källbyte, fjärrknappar) står kvar.
- Körs med `npx vitest run` i `plugins/live-tv`. Två kända fel i ligasidans tester finns sedan tidigare.

## Byggordning

1. `tokens.ts`, `icons.tsx`, `timeline-model.ts`, `title-clean.ts`.
2. TV: lägesmaskinen, grundvyn (titelblock, tidslinje, knapprad, Next), zappkortet.
3. TV: panelen (Channels, Matches, Sources), tablån, ljudpanelen.
4. Desktop: grundvy, panel, tablå, ljudpanel.
5. Mobil stående och liggande, med lås och tablå.
6. Den gamla kromen och dess tester tas bort; inställningar som inte längre gäller städas.

Förhandsvisning på Mi Boxen efter steg 2 och 3, innan desktop och mobil byggs.

## Klart när

Handoffens lista gäller, plus:

- [ ] Inga funktioner ur tabellen under "Paneler och knappar" har försvunnit.
- [ ] Kanal utan cache: linjen visar programmet, pilhopp gör inget och säger varför.
- [ ] Android: linjen står på LIVE när spelaren ligger inom motorns tolerans.
- [ ] Mi Box: panelen öppnas utan märkbart hack; bläddring i kanallistan följer fjärren.
- [ ] Synläget (stor text, fet stil) är kontrollerat på alla fyra ytor.

## Lämnat åt byggaren

Exakta mått läses ur `kallfiler/` (TV.dc.html, Main.dc.html, Phone.dc.html, PhoneLandscape.dc.html). Animationer, övergångar och hur listor fönstras väljs av byggaren inom handoffens regler.

## Öppen fråga

1. **Multiview.** Handoffen ritar multiview inne i spelaren och kallar den ett förslag. Den här designen lämnar dagens multiview-vy som den är. Ska den göras om enligt handoffen blir det ett eget steg efter det här.
