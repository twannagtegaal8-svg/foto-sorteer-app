import { diagnoseButton } from '../diagnose';
import { CONTACT_ACCESS_KEY } from '../../contact/config';
import { h } from '../dom';

const faq = (q: string, a: string) => h('details', { class: 'faq' }, h('summary', {}, q), h('p', {}, a));

export function infoTab(): HTMLElement {
  return h('div', { class: 'page tabpage' },
    h('h1', {}, 'Uitleg'),
    h('p', { class: 'lead' }, 'Zo werkt Mapjesmaker, en dit gebeurt er met je foto’s.'),
    h('div', { class: 'cards' },
      h('section', { class: 'card' },
        h('h2', {}, 'In vier stappen'),
        h('ol', { class: 'how' },
          h('li', {}, h('b', {}, 'Kies je bestanden'), 'Sleep foto’s, video’s of een hele map erin. Hoeveel het er zijn maakt niet uit.'),
          h('li', {}, h('b', {}, 'Mapjesmaker kijkt mee'), 'Datum, plaats en reis komen uit de bestanden zelf. Wat er op een foto staat en wie erop staat bekijkt Mapjesmaker met een herkenningsmodel in je browser.'),
          h('li', {}, h('b', {}, 'Jij beantwoordt een paar vragen'), 'Voor elke nieuwe persoon vraagt Mapjesmaker één keer of het familie is.'),
          h('li', {}, h('b', {}, 'Bewaar de mappen'), 'Op een computer schrijft Mapjesmaker ze naar een map of harde schijf. Op een telefoon krijg je zipbestanden.'))),
      h('section', { class: 'card' },
        h('h2', {}, 'Je privacy'),
        h('p', {}, 'Je foto’s en video’s worden nooit geüpload. Alles gebeurt op je eigen apparaat. Alleen de herkenningsmodellen worden één keer gedownload.'),
        h('p', {}, 'Mapjesmaker verandert of verwijdert je originele bestanden nooit. Het maakt alleen kopieën in nieuwe mappen.'),
        ...(CONTACT_ACCESS_KEY ? [h('p', {}, 'Stuur je zelf een bericht via Contact, dan gaat alleen die tekst (en je e-mailadres, als je dat invult) via de dienst Web3Forms naar de maker van Mapjesmaker.')] : []),
        h('h2', {}, 'Welke apparaten?'),
        h('p', {}, 'Op een computer met Chrome of Edge kun je rechtstreeks naar een map bewaren. In andere browsers en op telefoons bewaar je zipbestanden.'))),
    faqSection(),
    h('section', { class: 'card' },
      h('h2', {}, 'Iets werkt niet?'),
      h('p', {}, 'Kopieer hier een korte samenvatting van je apparaat en wat er gebeurde. Zo kunnen we sneller helpen. Er staan geen foto’s, gezichten of bestandsnamen in.'),
      diagnoseButton('btn')));
}

const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function faqSection(): HTMLElement {
  const items = [
    faq('Hoe weet Mapjesmaker dat het een vakantie is?', 'Mapjesmaker zoekt de plek waar je de meeste foto’s maakt en ziet dat als thuis. Foto’s van twee of meer dagen achter elkaar op meer dan 50 kilometer van huis zijn een reis. Dat werkt alleen als de foto’s een locatie hebben.'),
    faq('Waarom staan sommige foto’s in Overig?', 'Dat zijn foto’s zonder herkenbaar onderwerp, zonder bekende personen en zonder reis. Foto’s die je via WhatsApp kreeg, hebben meestal geen locatie of opnamedatum meer.'),
    faq('Waarom is er geen map voor een onderwerp met maar één foto?', 'Een map met één of twee foto’s is zonde van een map. Mapjesmaker voegt zulke kleine mappen samen met verwante onderwerpen, bijvoorbeeld Honden bij Dieren. Wil je het anders, verplaats de foto in het controleren-scherm naar een map met een eigen naam.'),
    faq('Mapjesmaker herkent iemand niet. Wat nu?', 'Ga naar Mensen en pas de keuze aan, of laat Mapjesmaker de persoon vergeten. Gezichten vergelijken is lastig: familieleden en baby’s kunnen door elkaar lopen, en foto’s waarop iemand klein of van opzij te zien is herkent Mapjesmaker minder goed. Je kunt altijd een foto in het controleren-scherm naar een andere map zetten.'),
    faq('Kan ik eerdere sorteringen terugzien en er nieuwe foto’s bij doen?', 'Ja. Zodra je een sortering bewaart, onthoudt Mapjesmaker de mappen, het aantal bestanden en een paar kleine voorbeeldplaatjes. Je ziet ze onder Eerder. Kies daar Nieuwe foto’s hierbij sorteren, en Mapjesmaker zet nieuwe foto’s in de mappen van de vorige keer, ook als het er maar een paar zijn. Bewaarde je naar een map op je computer, dan kun je weer naar dezelfde map schrijven (de browser vraagt daar toestemming voor). Bestaande mappen worden aangevuld en er wordt niets overschreven. Heb je zipbestanden gedownload, pak ze dan uit in de map van de vorige keer. De geschiedenis staat alleen in deze browser, zonder je foto’s zelf.'),
    faq('Waarom zijn er niet voor elk onderwerp mappen?', 'Mapjesmaker maakt liever een paar duidelijke mappen dan veel kleine. Onderwerpen met maar een paar foto’s gaan samen in een bredere map, bijvoorbeeld Dieren, en wat daarna nog los staat komt in Overig. Per jaar maakt Mapjesmaker hooguit tien mappen. Reizen, familie en je eigen mappen blijven altijd los staan.'),
    faq('Kan ik dit later opnieuw doen?', 'Ja. Mapjesmaker onthoudt wie je kent in deze browser, ook als je de website sluit. Een volgende keer krijg je dus minder vragen.'),
    faq('Kan Mapjesmaker zelf nieuwe mappen leren?', 'Ja. Verplaats foto’s naar een map met een eigen naam, bijvoorbeeld “Voetbal Daan”. Mapjesmaker onthoudt hoe die foto’s eruitzien, stelt gelijkende foto’s voor en zet ze een volgende keer er zelf in. Dat werkt het best voor foto’s van dezelfde plek of gebeurtenis, niet voor alle foto’s van één soort. Alleen de naam en een vingerafdruk van de foto’s worden bewaard, nooit de foto’s zelf. Je ziet en beheert de mappen onder Mensen.'),
    faq('Mapjesmaker zegt dat foto’s in Overig op elkaar lijken. Wat is dat?', 'Mapjesmaker vergelijkt de foto’s in Overig met elkaar. Zijn er minstens drie die sterk lijken, bijvoorbeeld dezelfde plek of gebeurtenis, dan stelt Mapjesmaker een eigen map voor. Jij kiest de naam of zegt “Laat maar”. Foto’s van dezelfde reeks krijgen ook automatisch hetzelfde onderwerp, als Mapjesmaker het onderwerp van één ervan wel herkent.'),
    faq('Kan ik foto’s uit de sortering halen?', 'Ja. Selecteer foto’s en kies Niet meenemen, of open een foto en kies Niet meenemen. De foto wordt dan niet meegenomen naar de nieuwe mappen. Ongedaan maken kan direct erna. Een website mag je originele bestanden niet van je computer wissen, dus die blijven staan; wil je ze echt kwijt, verwijder ze dan zelf op je computer.'),
    faq('Wat doet Mapjesmaker met screenshots?', 'Mapjesmaker herkent screenshots aan de bestandsnaam en aan wat erop staat, als de foto niet met een camera is gemaakt. Ze krijgen geen vragen over de mensen die erop staan en Mapjesmaker biedt aan ze weg te laten, al tijdens het bekijken.'),
    faq('Wat wordt er van mijn foto’s onthouden?', 'Per foto het onderwerp en kenmerken van de gezichten erop, ook van mensen die geen familie zijn, zodat dezelfde foto’s een volgende keer sneller gaan. De foto’s zelf worden niet bewaard en niets verlaat je apparaat. Wissen doe je onder Mensen, bij Fotogeheugen.'),
    faq('Blijft alles bewaard als ik de website sluit?', 'Mensen en geleerde mappen wel. Een sortering waar je mee bezig bent wordt ook automatisch bewaard op dit apparaat: je antwoorden, mapnamen en verplaatsingen. Je foto’s zelf worden nergens bewaard, dus kies ze na het vernieuwen opnieuw om verder te gaan. Is de sortering naar schijf of zip geschreven, dan wordt die automatische kopie gewist. Een browser kan opgeslagen gegevens opruimen als de schijf bijna vol is. Bewaar het geheugen daarom ook als bestand onder Mensen.'),
    faq('Wat is het Foto-duel?', 'Je ziet twee foto’s tegelijk en tikt op de mooiste. Na een paar rondes zie je jouw top 10, die je in de map Favorieten kunt zetten. Je start het bij een map in het controleren-scherm of op de pagina van een persoon.'),
    faq('Wat is Toen en nu?', 'Op de pagina van een persoon (onder Mensen) staan de oudste en de nieuwste foto naast elkaar, met hoeveel tijd ertussen zit. Met de pijltjes kies je andere foto’s, en je maakt er een plaatje van om te bewaren of te versturen. Het werkt als de foto’s een opnamedatum hebben en er minstens een maand tussen zit.'),
    faq('Werken iPhone-foto’s (HEIC) ook?', 'Ja. Kan je browser ze niet zelf tonen, dan maakt Mapjesmaker op je eigen apparaat zelf een voorbeeld. In de mappen komt gewoon je originele HEIC-bestand.'),
    faq('Kan ik Mapjesmaker op mijn telefoon gebruiken?', 'Ja, kies je foto’s en bewaar de zipbestanden. Een hele fotobibliotheek in één keer is voor een telefoon zwaar; doe het dan in delen.'),
  ];
  const none = h('p', { class: 'faq-none', hidden: '' }, 'Geen vragen gevonden. Probeer een ander woord.');
  none.hidden = true;
  const find = h('input', { type: 'search', class: 'faq-find', placeholder: 'Zoek in de vragen', 'aria-label': 'Zoek in de veelgestelde vragen' });
  find.addEventListener('input', () => {
    const q = norm(find.value.trim());
    let shown = 0;
    for (const d of items) { d.hidden = !!q && !norm(d.textContent ?? '').includes(q); if (!d.hidden) shown++; }
    none.hidden = shown > 0;
  });
  return h('section', { class: 'card' }, h('h2', {}, 'Veelgestelde vragen'), find, ...items, none);
}
