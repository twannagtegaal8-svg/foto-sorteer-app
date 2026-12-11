import { topicById, FORMATS } from '../content.ts';
import { rng } from '../rng.ts';
import type { Format, Plan, Post, Provider, Script, ScriptLine, Strategy, Tone, Trend } from '../types.ts';

/** What the free provider understands from a note like "maak het korter". Anything else just makes it try another variant. */
export function readFeedback(feedback: string | undefined): { shorter?: boolean; longer?: boolean; tone?: Tone; otherTopic?: boolean; otherFormat?: boolean } {
  const f = (feedback ?? '').toLowerCase();
  return {
    shorter: /korter|inkorten|te lang/.test(f) || undefined,
    longer: /langer|uitgebreider|te kort/.test(f) || undefined,
    tone: /rustig|kalm/.test(f) ? 'rustig' : /energi|snel|dynamisch/.test(f) ? 'energiek' : /speels|grappig|luchtig|humor/.test(f) ? 'speels' : undefined,
    otherTopic: /ander onderwerp|ander thema|ander idee/.test(f) || undefined,
    otherFormat: /ander formaat|andere opzet|andere invalshoek/.test(f) || undefined,
  };
}

export function chooseFormat(seed: number, avoid?: Format, weights: Record<string, number> = {}): Format {
  const r = rng(seed);
  const pool = FORMATS.filter(f => f !== avoid);
  const bag = pool.flatMap(f => Array<Format>(Math.max(1, Math.round((weights[f] ?? 1) * 3))).fill(f));
  return r.pick(bag);
}

const TONE_FOR: Record<Format, Tone[]> = { tips: ['rustig', 'energiek'], mythe: ['energiek', 'speels'], 'voor-na': ['speels', 'rustig'], vraag: ['rustig', 'speels'] };
const CTA_LINES = ['Probeer Mapjesmaker', 'Sorteer vanzelf met Mapjesmaker', 'Mapjesmaker doet het voor je'];

export function makePlan(format: Format, seed: number, feedback?: string, previousSeconds?: number): Plan {
  const fb = readFeedback(feedback);
  const r = rng(seed);
  // "korter" asked again after an already short video goes down to the minimum of three scenes
  const compact = !!fb.shorter && (previousSeconds ?? 99) <= 15;
  const tips = compact ? 1 : fb.shorter ? 2 : fb.longer ? 4 : r.pick([3, 3, 3, 2]);
  const beats: Plan['beats'] = [{ id: 's1', purpose: 'hook', seconds: 3 }];
  if (format === 'tips') for (let i = 0; i < tips; i++) beats.push({ id: `s${i + 2}`, purpose: 'punt', seconds: 4 });
  else {
    beats.push({ id: 's2', purpose: 'punt', seconds: 4 });
    if (!compact) beats.push({ id: 's3', purpose: 'bewijs', seconds: 4 });
    if (fb.longer && format === 'mythe') beats.push({ id: 's4', purpose: 'punt', seconds: 4 });
  }
  beats.push({ id: `s${beats.length + 1}`, purpose: 'cta', seconds: 4 });
  return { format, beats, targetSeconds: beats.reduce((a, b) => a + b.seconds, 0) };
}

export const localProvider: Provider = {
  name: 'lokaal (gratis, regelgebaseerd)',
  paid: false,

  async strategy({ trend, insights, feedback }, seed) {
    const r = rng(seed);
    const fb = readFeedback(feedback);
    const tone: Tone = fb.tone ?? r.pick(TONE_FOR[chooseFormat(seed)]);
    const t = topicById(trend.topicId);
    const strategy: Strategy = {
      audience: 'Mensen met een volle telefoon of camerarol die hun foto’s en video’s willen opruimen',
      goal: 'Kennismaken met Mapjesmaker via één bruikbare tip',
      tone,
      hookStyle: tone === 'speels' ? 'herkenbaar en met een knipoog' : tone === 'energiek' ? 'stellig en snel' : 'rustig en uitnodigend',
      keyMessage: t ? `${t.title}: een kleine stap, direct toepasbaar` : trend.topic,
      cta: 'Probeer Mapjesmaker, je foto’s blijven op je eigen apparaat',
      notes: insights.note ? `Geleerd van eerdere beslissingen: ${insights.note}` : 'Nog geen eerdere beslissingen om van te leren',
    };
    return strategy;
  },

  async script({ trend, strategy, plan, feedback }, seed) {
    const t = topicById(trend.topicId);
    if (!t) throw new Error(`Onbekend onderwerp: ${trend.topicId}`);
    const r = rng(seed);
    const hook = r.pick(t.hooks);
    const tips = r.shuffle(t.tips);
    const cta = r.pick(CTA_LINES);
    const lines: ScriptLine[] = [];
    let tipIdx = 0;
    for (const b of plan.beats) {
      if (b.purpose === 'hook') {
        if (plan.format === 'mythe') lines.push({ id: b.id, purpose: 'hook', short: t.myth, text: `Mythe: ${t.myth}.`, seconds: b.seconds });
        else if (plan.format === 'voor-na') lines.push({ id: b.id, purpose: 'hook', short: t.chaos, text: `Voor: ${t.chaos}.`, seconds: b.seconds });
        else if (plan.format === 'vraag') lines.push({ id: b.id, purpose: 'hook', short: t.question, text: t.question, seconds: b.seconds });
        else lines.push({ id: b.id, purpose: 'hook', short: trimHeadline(hook), text: hook, seconds: b.seconds });
      } else if (b.purpose === 'cta') {
        lines.push({ id: b.id, purpose: 'cta', short: 'Mapjesmaker', text: `${cta}. ${strategy.tone === 'speels' ? 'Je map-chaos is zo opgelost.' : 'Alles blijft op je eigen apparaat.'}`, seconds: b.seconds });
      } else if (plan.format === 'tips') {
        const [short, full] = tips[tipIdx++ % tips.length];
        lines.push({ id: b.id, purpose: b.purpose, short, text: full, seconds: b.seconds });
      } else if (plan.format === 'mythe') {
        if (b.purpose === 'punt') lines.push({ id: b.id, purpose: 'punt', short: t.truth[0], text: `Dat klopt niet: ${t.truth[0].toLowerCase()}.`, seconds: b.seconds });
        else lines.push({ id: b.id, purpose: 'bewijs', short: 'Zo werkt het', text: t.truth[1], seconds: b.seconds });
      } else if (plan.format === 'voor-na') {
        if (b.purpose === 'punt') lines.push({ id: b.id, purpose: 'punt', short: t.order, text: `Na: ${t.order}.`, seconds: b.seconds });
        else { const [short, full] = tips[0]; lines.push({ id: b.id, purpose: 'bewijs', short, text: full, seconds: b.seconds }); }
      } else {
        if (b.purpose === 'punt') lines.push({ id: b.id, purpose: 'punt', short: t.answer[0], text: t.answer[0], seconds: b.seconds });
        else lines.push({ id: b.id, purpose: 'bewijs', short: 'Dus', text: t.answer[1], seconds: b.seconds });
      }
    }
    void feedback;
    const wordCount = lines.reduce((a, l) => a + l.text.split(/\s+/).filter(Boolean).length, 0);
    return { title: t.title, format: plan.format, lines, totalSeconds: lines.reduce((a, l) => a + l.seconds, 0), wordCount };
  },

  async post({ trend, strategy, script }, seed) {
    const t = topicById(trend.topicId);
    const r = rng(seed);
    const first = script.lines[0].text;
    const closing = r.pick(['Meer op mapjesmaker.nl', 'Probeer het op mapjesmaker.nl', 'Kijk op mapjesmaker.nl']);
    const caption = `${script.title}: ${first} ${closing}`.replace(/\s+/g, ' ').trim();
    const tags = [...(t?.tags ?? []), '#mapjesmaker'];
    void strategy;
    return { title: script.title, caption: caption.slice(0, 220), hashtags: Array.from(new Set(tags)).slice(0, 5) };
  },
};

function trimHeadline(s: string): string {
  const words = s.replace(/[.?!]+$/, '').split(/\s+/);
  return words.length <= 5 ? words.join(' ') : words.slice(0, 5).join(' ') + '…';
}
export type { Trend };
