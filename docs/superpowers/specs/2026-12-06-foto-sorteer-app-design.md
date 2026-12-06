# Foto-sorteer-app: ontwerp

## Waarom
De gebruiker heeft veel foto's door elkaar en wil die zonder handwerk netjes in mapjes hebben (bijv. "Vakantie Spanje", "Familie", "2025"). Die mapjes downloadt of schrijft hij naar zijn computer of harde schijf. Het aantal foto's mag niet beperkt zijn.

## Doelen
- Gebruiker gooit een onbeperkt aantal foto's erin (map kiezen of slepen).
- De app bepaalt zelf de categorieën. De gebruiker maakt ze niet handmatig.
- Eén keer per nieuwe persoon vraagt de app: "Is dit familie?" (Ja / Nee / Vriend / Overslaan).
- De app onthoudt die antwoorden en gebruikt ze voor alle volgende foto's. Een correctie van de gebruiker werkt direct door.
- Resultaat: een mappenstructuur op de schijf van de gebruiker.
- Nederlandstalige interface.

## Niet-doelen
- Geen accounts, geen delen, geen toegang vanaf telefoon of andere apparaten.
- Geen foto's bewerken of verbeteren.
- Geen online opslag.

## Anti-doelen (dan is het mislukt, ook als het technisch werkt)
- Foto's verlaten de computer van de gebruiker (ook niet voor AI of kaartopzoeking).
- Een vraag per foto in plaats van per persoon.
- Verloren of beschadigde originelen. De app wijzigt of verwijdert de bronbestanden nooit.

## Aanpakken
- **A. Alles in de browser (gekozen: mijn keuze, de gebruiker heeft niet expliciet gekozen).** Gratis, privé, geen opslaglimiet omdat er geen server is. Nadelen: alleen Chrome/Edge op desktop (voor schrijven naar een gekozen map), en de AI is kleiner dan een clouddienst.
- **B. Online app met accounts.** Toegang vanaf elk apparaat, slimmere AI. Maar onbeperkte opslag kost geld per maand, foto's staan op andermans servers, en het is veel meer werk.
- Waarom A: het past bij "onbeperkt" en privacy, en de gebruiker noemde alleen downloaden naar de eigen schijf.

## Ontwerp (alles een keuze van mij tenzij anders vermeld)
**Invoer.** De gebruiker kiest een bronmap of sleept bestanden. De app leest de foto's op hun plek en kopieert ze niet naar eigen opslag. Verwerking gebeurt in kleine batches met een voortgangsbalk.

**Automatische categorieën.**
- *Jaar (en maand):* uit de opnamedatum in de foto, anders uit de bestandsdatum.
- *Plaats/land:* uit GPS in de foto, omgezet met een meegeleverde offline plaatsenlijst, zodat er geen coördinaten naar buiten gaan.
- *Vakantie:* "thuis" is de plek waar de meeste foto's zijn gemaakt. Twee of meer opeenvolgende dagen ver van huis wordt een reis, genoemd naar de plaats of het land (bijv. "Vakantie Spanje").
- *Wat erop staat* (strand, eten, huisdier, bergen...): een klein AI-model dat in de browser draait.
- *Mensen:* gezichten worden gevonden en gegroepeerd in de browser. Per nieuwe groep vraagt de app "Is dit familie?" met knoppen Ja / Nee / Vriend / Overslaan. Foto's met een bekend gezicht komen automatisch in *Familie* of *Vrienden*.

**Geheugen ("leren").** De app bewaart per persoon het gezichtskenmerk en het antwoord van de gebruiker in de browseropslag. Nieuwe foto's worden daarmee vergeleken. Dit is onthouden en matchen, geen model trainen. Omdat browseropslag kan verdwijnen, kan de gebruiker het geheugen exporteren en importeren als bestand.

**Eén map of meerdere per foto.** De gebruiker koos niet expliciet. Mijn keuze: elke foto komt in één map, volgens deze voorrang: Vakantie, dan Familie/Vrienden, dan Jaar. Dat voorkomt dubbele kopieën. Een instelling "ook kopiëren naar andere passende mappen" kan later.

**Uitvoer.** Gebruiker kiest een doelmap; de app schrijft daar de mappen en kopieën heen (File System Access API). Geen doelmap beschikbaar: download als zipbestanden per map. De bronbestanden blijven onaangeroerd. Bij gelijke bestandsnamen komt er een nummer achter, nooit overschrijven.

**Onderdelen.** Importeren, analyseren (EXIF, plaats, inhoud, gezichten), vragenscherm voor mensen, overzicht van de voorgestelde mappen (met mogelijkheid om een map te hernoemen of foto's te verplaatsen voor het schrijven), exporteren, geheugen exporteren/importeren.

## Wat de bouwer zelf mag invullen
Keuze van bibliotheken en modellen, drempels voor gezichtsherkenning en reisdetectie, exacte mapnamen, layout en uiterlijk, hoe grote verzamelingen (tienduizenden foto's) vlot blijven.

## Video's en mappenstructuur (besloten met de gebruiker)
Foto's en video's worden gescheiden. De structuur is jaar eerst, daarbinnen de categorie, met "Foto's" of "Video's" in elke mapnaam:

```
Foto's 2026/
  Foto's Vakantie Spanje/   <- de foto's zelf
  Foto's Familie/
  Foto's Overig/
Video's 2026/
  Video's Vakantie Spanje/  <- de video's zelf
  Video's Familie/
```

- Dit vervangt de eerdere voorrangsregel: de foto komt in het jaar-map van zijn opnamedatum, en daarbinnen in één categoriemap (voorrang: Vakantie, dan Familie/Vrienden, dan inhoud zoals "Eten", anders "Overig"). Zo staat elk bestand op één plek en zijn er geen dubbele kopieën. (Mijn invulling van het voorbeeld van de gebruiker.)
- Video's krijgen dezelfde analyse: datum en GPS uit de videobestanden, vakantie-herkenning, en inhoud en gezichten via enkele stilstaande beelden uit de video (mijn keuze, om het licht te houden). Zonder datum of plaats: "Video's Overig".
- Foto's en video's van dezelfde reis krijgen dezelfde naam, zodat de twee takken gelijk lopen.
- Grote video's zijn zwaar voor de browser en zeker voor telefoons; de app leest ze in stukken en toont voortgang.

## Website en telefoon (besloten met de gebruiker)
De app is een website op een eigen webadres, te openen op computer én telefoon. Verwerking blijft in de browser van het apparaat zelf; foto's gaan nooit naar een server.
- *Computer (Chrome/Edge):* bronmap kiezen en rechtstreeks naar een doelmap schrijven.
- *Telefoon:* foto's kiezen via de fotokiezer (map kiezen en direct schrijven werkt op telefoons niet betrouwbaar); uitvoer als zipbestanden per map. Op een telefoon is "onbeperkt" in praktijk beperkt door het geheugen; de app verwerkt daarom in kleine batches en zipt per map.
- *Geheugen* (herkende gezichten en antwoorden) staat per apparaat. Telefoon en computer delen het niet automatisch; wel via de exporteer/importeer-functie.
- Het publiceren van het webadres gebeurt pas na goedkeuring van het ontwerp en het bouwplan.

## Risico's
- Gezichtsherkenning in de browser is trager en minder precies dan in de cloud; foute groepen moeten makkelijk te corrigeren zijn.
- Foto's zonder GPS of datum belanden in een map "Overig".
- Browsers anders dan Chrome/Edge vallen terug op zip.
