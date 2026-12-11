import type { Format } from './types.ts';

/** One topic Mapjesmaker can talk about. Only claims the product really makes: sorts photos/videos into folders, everything stays on the device. */
export interface Topic {
  id: string; title: string;
  hooks: string[];
  /** [short on-screen headline, full subtitle sentence] */
  tips: [string, string][];
  myth: string; truth: [string, string];
  chaos: string; order: string;
  question: string; answer: [string, string];
  tags: string[];
  /** months (1-12) in which this topic is extra relevant */
  months?: number[];
  keywords: string[];
}

export const TOPICS: Topic[] = [
  {
    id: 'screenshots', title: 'Screenshots opruimen',
    hooks: ['Je telefoon staat vol met screenshots.', 'Hoeveel screenshots staan er op jouw telefoon?', 'Dit is de snelste foto-opruiming.'],
    tips: [
      ['Begin met screenshots', 'Begin met screenshots: die kun je bijna altijd weggooien.'],
      ['Sorteer op datum', 'Sorteer op datum en gooi alles van vorig jaar weg.'],
      ['Bewaar alleen bewijs', 'Bewaar alleen wat je echt nodig hebt, zoals een bonnetje.'],
      ['Doe het wekelijks', 'Doe het elke week, dan kost het maar vijf minuten.'],
    ],
    myth: 'Opruimen kost uren', truth: ['Vijf minuten per week', 'Vijf minuten per week is genoeg om bij te blijven.'],
    chaos: 'Duizenden screenshots door elkaar', order: 'Alles in vaste mappen',
    question: 'Wanneer heb je voor het laatst opgeruimd?', answer: ['Weet je het niet?', 'Dan is het te lang geleden. Begin klein, met één map.'],
    tags: ['#fotoopruimen', '#telefoonopslag', '#digitaalopruimen'], keywords: ['screenshot', 'opslag', 'telefoon', 'opruimen'],
  },
  {
    id: 'vakantie', title: "Vakantiefoto's sorteren",
    hooks: ["Terug van vakantie met 800 foto's?", "Vakantiefoto's blijven altijd liggen.", "Zo sorteer je je vakantiefoto's snel."],
    tips: [
      ['Eén map per reis', "Maak één map per reis, met de plek en het jaar in de naam."],
      ['Kies de beste', "Kies per dag de drie beste foto's en laat de rest staan."],
      ['Doe het meteen', 'Sorteer meteen na thuiskomst, dan weet je nog wat het was.'],
      ['Laat het automatisch', "Laat een app de foto's vanzelf in mappen zetten."],
    ],
    myth: "Sorteren doe je later wel", truth: ['Later wordt nooit', "Hoe langer je wacht, hoe groter de berg foto's wordt."],
    chaos: "800 vakantiefoto's door elkaar", order: 'Een map per reis',
    question: "Waar staan je vakantiefoto's van vorig jaar?", answer: ['In de camerarol?', "Dan vind je ze alleen door eindeloos te scrollen."],
    tags: ['#vakantiefotos', '#fotosorteren', '#reisfotos'], months: [7, 8, 9, 6], keywords: ['vakantie', 'reis', 'zomer', 'strand'],
  },
  {
    id: 'dubbel', title: "Dubbele foto's",
    hooks: ["Je hebt vast dubbele foto's.", "Waarom staat alles twee keer op je telefoon?", "Dubbele foto's kosten je opslag."],
    tips: [
      ['Let op serie-opnames', "Van een serie foto's hoef je maar één te bewaren."],
      ['Kijk naar de datum', 'Foto’s met dezelfde tijd zijn vaak dubbel.'],
      ['Bewaar de scherpste', 'Houd de scherpste over en gooi de rest weg.'],
      ['Ruim maandelijks op', 'Eén keer per maand opruimen houdt het klein.'],
    ],
    myth: "Opslag is onbeperkt", truth: ['Opslag raakt vol', "En dubbele foto's nemen de meeste ruimte in."],
    chaos: 'Elke foto twee keer', order: 'Alleen de beste foto',
    question: "Hoeveel van je foto's zijn eigenlijk dubbel?", answer: ["Meer dan je denkt.", "Kies altijd de scherpste en ruim de rest op."],
    tags: ['#dubbelefotos', '#opslagvol', '#fotoopruimen'], keywords: ['dubbel', 'opslag', 'icloud', 'opslagruimte'],
  },
  {
    id: 'privacy', title: "Foto's privé houden",
    hooks: ["Waar staan je foto's eigenlijk?", "Je foto's zijn privé. Hou het zo.", "Hoeveel van je foto's staan online?"],
    tips: [
      ['Kies zelf waar', "Bepaal zelf waar je foto's staan."],
      ['Sorteer op je apparaat', "Mapjesmaker sorteert op je eigen apparaat."],
      ['Niets uploaden', "Je foto's hoeven er niet voor online."],
      ['Deel bewust', 'Deel alleen wat je echt wilt delen.'],
    ],
    myth: 'Slim sorteren kan alleen online', truth: ['Het kan ook lokaal', "Mapjesmaker sorteert op je eigen apparaat, zonder uploaden."],
    chaos: "Foto's overal verspreid", order: "Alles op je eigen apparaat",
    question: "Wie kan er bij jouw foto's?", answer: ["Bij Mapjesmaker alleen jij.", "Alles blijft op je eigen apparaat."],
    tags: ['#privacy', '#fotoprivacy', '#digitaalveilig'], keywords: ['privacy', 'cloud', 'datalek', 'avg', 'veilig'],
  },
  {
    id: 'personen', title: "Foto's per persoon",
    hooks: ["Zoek je foto's van één persoon?", "Alle foto's van opa op één plek?", "Zo vind je foto's van iemand terug."],
    tips: [
      ['Maak een map per persoon', "Maak een map per persoon die je vaak fotografeert."],
      ['Begin met familie', 'Begin met familie en vrienden, dat zijn de meeste foto’s.'],
      ['Kies een duidelijke naam', 'Gebruik een duidelijke naam, zodat je het later terugvindt.'],
      ['Check de groepsfoto’s', 'Kijk ook naar groepsfoto’s, daar staat iedereen op.'],
    ],
    myth: "Je vindt het wel terug", truth: ['Scrollen kost tijd', "Mappen per persoon maken zoeken overbodig."],
    chaos: "Opa staat overal tussen", order: 'Een map met alle foto’s van opa',
    question: "Hoe snel vind jij alle foto’s van je ouders?", answer: ["Niet snel?", "Dan helpt een map per persoon."],
    tags: ['#familiefotos', '#fotosorteren', '#herinneringen'], keywords: ['familie', 'kinderen', 'opa', 'oma', 'gezicht'],
  },
  {
    id: 'backup', title: "Back-up van je foto's",
    hooks: ["Wat gebeurt er als je telefoon kwijt is?", "Staan je foto's op één plek?", "Je foto's verdienen een back-up."],
    tips: [
      ['Gebruik twee plekken', "Bewaar je foto's op minstens twee plekken."],
      ['Sorteer eerst', 'Sorteer eerst, dan hoef je niet alles te bewaren.'],
      ['Maak er een gewoonte van', 'Plan elke maand een vast moment voor je back-up.'],
      ['Test het eens', 'Open eens een back-up om te kijken of het werkt.'],
    ],
    myth: 'Mijn telefoon bewaart alles wel', truth: ['Telefoons gaan stuk', "Zonder back-up ben je je foto’s kwijt."],
    chaos: 'Alles op één telefoon', order: 'Foto’s veilig op twee plekken',
    question: "Waar staat de back-up van je foto's?", answer: ['Geen idee?', "Dan is het tijd voor een back-up."],
    tags: ['#backup', '#fotosbewaren', '#digitaalopruimen'], keywords: ['back-up', 'backup', 'kwijt', 'dataverlies', 'opslag'],
  },
  {
    id: 'jaaroverzicht', title: "Jaaroverzicht van je foto's",
    hooks: ["Welke foto's horen bij jouw jaaroverzicht?", "Het jaar is bijna voorbij.", "Maak nu je foto-jaaroverzicht."],
    tips: [
      ['Een map per maand', "Maak per maand een map en zet er de beste foto's in."],
      ['Kies tien topfoto’s', 'Kies tien foto’s die jouw jaar het best samenvatten.'],
      ['Ruim eerst op', "Gooi eerst alles weg wat mislukt of dubbel is."],
      ['Bewaar het goed', 'Bewaar het overzicht op een plek waar je het terugvindt.'],
    ],
    myth: 'Een jaaroverzicht kost dagen', truth: ['Een avond is genoeg', "Met een goede sortering ben je er snel doorheen."],
    chaos: "Een jaar aan foto's door elkaar", order: 'Een overzicht per maand',
    question: "Wat was jouw mooiste moment van dit jaar?", answer: ["Staat die foto in een map?", "Zo niet, dan is het nu tijd om te sorteren."],
    tags: ['#jaaroverzicht', '#fotoalbum', '#herinneringen'], months: [11, 12, 1], keywords: ['jaaroverzicht', 'kerst', 'oud en nieuw', 'terugblik', 'cadeau'],
  },
  {
    id: 'uitje', title: "Foto's van een uitje delen",
    hooks: ["Na elk uitje: honderden foto's.", "Zo deel je foto's van een uitje zonder chaos.", "Wie heeft die ene foto van gisteren?"],
    tips: [
      ['Verzamel alles', "Verzamel alle foto's van het uitje op één plek."],
      ['Gooi mislukte weg', 'Haal eerst de mislukte foto’s eruit.'],
      ['Eén map delen', "Deel één nette map in plaats van losse foto’s."],
      ['Doe het binnen een week', 'Doe het binnen een week, dan reageert iedereen nog.'],
    ],
    myth: "Foto's delen is gedoe", truth: ['Eén map is genoeg', "Sorteer eerst en deel dan één nette map."],
    chaos: "Foto's in tien groepschats", order: 'Eén map voor iedereen',
    question: "Waar staan de foto's van het laatste uitje?", answer: ["In de groepsapp?", "Verzamel ze liever in één map."],
    tags: ['#fotodelen', '#uitje', '#fotosorteren'], keywords: ['uitje', 'feest', 'verjaardag', 'groepsapp', 'whatsapp'],
  },
  {
    id: 'oude', title: "Oude foto's terugvinden",
    hooks: ["Ergens staat die ene foto.", "Oude foto's zijn zo zoek.", "Waar is die foto van drie jaar geleden?"],
    tips: [
      ['Sorteer op jaar', 'Sorteer je foto’s op jaar, dan zoek je veel sneller.'],
      ['Voeg een plek toe', 'Zet de plek in de mapnaam, dan herken je het meteen.'],
      ['Begin bij het oudste', 'Begin bij de oudste foto’s, die vergeet je anders.'],
      ['Houd het simpel', 'Kies een vaste indeling en houd je eraan.'],
    ],
    myth: "Oude foto's raak je kwijt", truth: ['Ze staan er nog', "Met een goede indeling vind je ze snel terug."],
    chaos: 'Foto’s van jaren door elkaar', order: 'Alles netjes op jaar',
    question: "Hoe oud is de oudste foto op je telefoon?", answer: ['Weet je het niet?', 'Met mappen per jaar zie je het meteen.'],
    tags: ['#oudefotos', '#herinneringen', '#fotosorteren'], keywords: ['oud', 'herinnering', 'terugvinden', 'nostalgie'],
  },
  {
    id: 'wazig', title: "Wazige foto's weggooien",
    hooks: ["Hoeveel wazige foto's bewaar jij?", "Mislukte foto's: weg ermee.", "Tien minuten voor een lichtere telefoon."],
    tips: [
      ['Zoom even in', 'Zoom in op het gezicht: is het niet scherp, dan weg ermee.'],
      ['Kies uit een serie', "Bewaar uit elke serie maar één foto."],
      ['Gooi vandaag weg', "Doe het vandaag, voordat het er weer honderden zijn."],
      ['Houd de beste', 'Houd alleen de foto’s die je echt mooi vindt.'],
    ],
    myth: 'Elke foto is een herinnering', truth: ['De beste foto telt', "Eén goede foto zegt meer dan tien wazige."],
    chaos: 'Wazige foto’s tussen de goede', order: 'Alleen scherpe foto’s',
    question: "Hoeveel van je foto's zijn eigenlijk mislukt?", answer: ['Meer dan je denkt.', "Ruim ze op en vind de goede sneller."],
    tags: ['#fotoopruimen', '#wazigefotos', '#opslagvol'], keywords: ['wazig', 'scherp', 'camera', 'opslag'],
  },
];

export const FORMATS: Format[] = ['tips', 'mythe', 'voor-na', 'vraag'];

export function topicById(id: string): Topic | undefined { return TOPICS.find(t => t.id === id); }

/** Words that must never appear in generated posts: unverifiable claims and other brands. */
export const BLOCKED_WORDS = [
  'gratis', 'garantie', 'gegarandeerd', '100%', 'nummer 1', 'beste app', 'veruit', 'wereldwijd',
  'google foto', 'icloud', 'apple', 'samsung', 'whatsapp', 'instagram', 'facebook', 'dropbox', 'onedrive',
];
