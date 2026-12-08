import { ALL_PROMPTS, createClipLabeler, matchLearned, pickLabel, similarityTo } from '../../src/ai/content';
import { LABELS, NOTHING_SPECIAL, groupOf, isAnimal } from '../../src/ai/labels';
import { decodeImage } from '../../src/media/frames';

const bmp = {} as ImageBitmap;
/** A scorer whose raw logits are `base` everywhere except the listed prompts. */
const logits = (hot: Record<string, number>, base = 0) => ALL_PROMPTS.map((p) => hot[p] ?? base);
const fake = (out: number[]) => async () => async () => out;

test('er zijn veel labels, elk met een groep en minstens één beschrijving', () => {
  expect(LABELS.length).toBeGreaterThanOrEqual(100);
  for (const l of LABELS) { expect(l.group).toBeTruthy(); expect(l.prompts.length).toBeGreaterThan(0); }
  expect(new Set(LABELS.map((l) => l.nl)).size).toBe(LABELS.length);
  expect(ALL_PROMPTS.length).toBe(LABELS.reduce((n, l) => n + l.prompts.length, 0) + NOTHING_SPECIAL.length);
});

test('groupOf en isAnimal', () => {
  expect(groupOf('Honden')).toBe('Dieren');
  expect(groupOf('bestaat niet')).toBeUndefined();
  expect(isAnimal('Honden')).toBe(true);
  expect(isAnimal('Strand')).toBe(false);
  expect(isAnimal(null)).toBe(false);
});

test('pickLabel kiest het label met de duidelijkste winnaar', () => {
  expect(pickLabel(logits({ 'a photo of a dog': 30 }))).toBe('Honden');
});
test('pickLabel: een label met meer beschrijvingen telt met zijn beste beschrijving', () => {
  expect(pickLabel(logits({ 'a photo of a beach': 5, 'a photo of people on a sandy beach': 31 }))).toBe('Strand');
});
test('pickLabel geeft null als niets duidelijk wint (alles even waarschijnlijk)', () => {
  expect(pickLabel(logits({}))).toBeNull();
});
test('pickLabel geeft null als twee onderwerpen even sterk zijn', () => {
  expect(pickLabel(logits({ 'a photo of a dog': 30, 'a photo of a cat': 30 }))).toBeNull();
});
test('pickLabel geeft null als een "niets bijzonders"-beschrijving wint', () => {
  expect(pickLabel(logits({ [NOTHING_SPECIAL[0]]: 30 }))).toBeNull();
});
test('pickLabel past bij het aantal logits', () => {
  expect(() => pickLabel([1, 2, 3])).toThrow();
});

test('label geeft het Nederlandse label via de scorer', async () => {
  const l = createClipLabeler(fake(logits({ 'a photo of a car': 30 })));
  expect(await l.label(bmp)).toBe('Auto’s');
});
test('de scorer krijgt alle beschrijvingen één keer, ook bij meerdere foto’s', async () => {
  let loads = 0, seen: string[] = [];
  const l = createClipLabeler(async (prompts) => { loads++; seen = prompts; return async () => logits({}); });
  await l.label(bmp); await l.label(bmp);
  expect(loads).toBe(1);
  expect(seen).toEqual(ALL_PROMPTS);
});
test('model dat faalt geeft null, gooit niet en wordt uitgeschakeld', async () => {
  const l = createClipLabeler(async () => async () => { throw new Error('boem'); });
  expect(await l.label(bmp)).toBeNull();
  expect(l.isDisabled?.()).toBe(true);
});
test('decodeImage geeft null voor een bestand dat niet decodeert', async () => {
  const create = async () => { throw new Error('kan niet'); };
  expect(await decodeImage(new File([new Uint8Array([1])], 'x.heic'), create as never)).toBeNull();
});

test('hangend model geeft null na de tijdslimiet en wordt na drie keer achter elkaar overgeslagen', async () => {
  let calls = 0;
  const hang = async () => async () => { calls++; return new Promise<never>(() => {}); };
  const l = createClipLabeler(hang, 30);
  const t0 = Date.now();
  expect(await l.label(bmp)).toBeNull();
  expect(Date.now() - t0).toBeLessThan(500);
  expect(l.isDisabled?.()).toBe(false);
  await l.label(bmp); await l.label(bmp);
  expect(l.isDisabled?.()).toBe(true);
  expect(await l.label(bmp)).toBeNull();
  expect(calls).toBe(3); // no fourth try
});
test('één time-out zet het herkennen van onderwerpen niet uit: de volgende foto wordt gewoon herkend', async () => {
  let calls = 0;
  const l = createClipLabeler(async () => async () => (++calls === 1 ? new Promise<never>(() => {}) : logits({ 'a photo of a car': 30 })), 30);
  expect(await l.label(bmp)).toBeNull();
  expect(l.isDisabled?.()).toBe(false);
  expect(await l.label(bmp)).toBe('Auto’s');
});
test('een geslaagde foto tussendoor zet de telling van time-outs weer op nul', async () => {
  const plan = ['hang', 'hang', 'ok', 'hang', 'hang', 'ok'];
  let i = 0;
  const l = createClipLabeler(async () => async () => (plan[i++] === 'hang' ? new Promise<never>(() => {}) : logits({})), 30);
  for (let n = 0; n < plan.length; n++) await l.label(bmp);
  expect(l.isDisabled?.()).toBe(false);
});
test('issues telt de time-outs, zodat een foto die door een haperend model is gegaan niet in de cache belandt', async () => {
  let calls = 0;
  const l = createClipLabeler(async () => async () => (++calls === 1 ? new Promise<never>(() => {}) : logits({})), 30);
  expect(l.issues?.()).toBe(0);
  await l.label(bmp);
  expect(l.issues?.()).toBe(1);
  await l.label(bmp);
  expect(l.issues?.()).toBe(1);
});

test('pickLabel: Sinterklaas en Feest moeten met ruime marge winnen, anders blijft het label leeg', () => {
  const sint = 'a photo of Sinterklaas, an old man with a long white beard in a red bishop robe and mitre';
  const party = 'a photo of a party with people celebrating';
  // a modest win (about a third of the probability) is not enough for these two...
  expect(pickLabel(logits({ 'a photo of a dog': 7.3 }, 3))).toBe('Honden'); // same margin is fine for an ordinary label
  expect(pickLabel(logits({ [sint]: 7.3 }, 3))).toBeNull();
  expect(pickLabel(logits({ [party]: 7.3 }, 3))).toBeNull();
  // ...a decisive one is
  expect(pickLabel(logits({ [sint]: 30 }))).toBe('Sinterklaas');
  expect(pickLabel(logits({ [party]: 30 }))).toBe('Feest');
});

test('describe geeft label én vingerafdruk; een scorer zonder vingerafdruk geeft null', async () => {
  const hot = logits({ 'a photo of a dog': 30 });
  const withEmb = createClipLabeler(async () => async () => ({ logits: hot, embedding: [0.6, 0.8] }));
  expect(await withEmb.describe!(bmp)).toEqual({ label: 'Honden', embedding: [0.6, 0.8] });
  const plain = createClipLabeler(fake(hot));
  expect(await plain.describe!(bmp)).toEqual({ label: 'Honden', embedding: null });
  expect(await plain.label(bmp)).toBe('Honden');
});

test('matchLearned: de beste geleerde map boven de grens wint, anders niets', () => {
  const cats = [{ name: 'Voetbal Daan', examples: [[1, 0]] }, { name: 'Tuin', examples: [[0, 1]] }];
  expect(matchLearned([0.9, 0.436], cats)).toBe('Voetbal Daan'); // cos 0.9
  expect(matchLearned([0.6, 0.8], cats)).toBe('Tuin'); // cos 0.8 with Tuin
  expect(matchLearned([0.7071, 0.7071], cats)).toBeNull(); // 0.71: too unsure
  expect(matchLearned([1, 0], [{ name: 'Leeg', examples: [] }])).toBeNull();
  expect(similarityTo([1, 0], [])).toBe(-1);
});

test('warm laadt het model alvast, één keer, en een mislukte download laat niets crashen', async () => {
  let loads = 0;
  const l = createClipLabeler(async () => { loads++; return async () => logits({ 'a photo of a car': 30 }); });
  l.warm!(); l.warm!();
  expect(await l.label({ width: 1, height: 1 } as ImageBitmap)).toBe('Auto’s');
  expect(loads).toBe(1);
  const broken = createClipLabeler(async () => { throw new Error('offline'); });
  expect(() => broken.warm!()).not.toThrow();
  expect(await broken.label({ width: 1, height: 1 } as ImageBitmap)).toBeNull();
});
