import type { Post, Provider, Script, Strategy } from '../types.ts';
import { localProvider } from './local.ts';

/**
 * Optional paid provider (Anthropic API). Off unless STUDIO_ALLOW_PAID_PROVIDERS=1, a key is set and the owner picked it.
 * It writes only the creative texts (strategy, script, post). Everything else stays rule-based. If a call fails or returns
 * something unusable, the free provider takes over so a production never stops because of it.
 */
export function claudeProvider(apiKey: string, fetchFn: typeof fetch, model: string): Provider {
  async function ask<T>(system: string, input: unknown, valid: (x: unknown) => x is T): Promise<T | null> {
    try {
      const res = await fetchFn('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: AbortSignal.timeout(60_000),
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model, max_tokens: 1500, system: `${system} Antwoord uitsluitend met geldige JSON, in het Nederlands.`, messages: [{ role: 'user', content: JSON.stringify(input) }] }),
      });
      if (!res.ok) return null;
      const body = await res.json() as { content?: { type: string; text?: string }[] };
      const text = body.content?.find(c => c.type === 'text')?.text ?? '';
      const parsed: unknown = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
      return valid(parsed) ? parsed : null;
    } catch { return null; }
  }
  const isStrategy = (x: unknown): x is Strategy => !!x && typeof x === 'object' && ['audience', 'goal', 'tone', 'hookStyle', 'keyMessage', 'cta', 'notes'].every(k => typeof (x as Record<string, unknown>)[k] === 'string') && ['rustig', 'energiek', 'speels'].includes((x as Strategy).tone);
  const isScript = (x: unknown): x is Script => !!x && typeof x === 'object' && Array.isArray((x as Script).lines) && (x as Script).lines.length >= 3 && (x as Script).lines.every(l => typeof l.short === 'string' && typeof l.text === 'string' && typeof l.seconds === 'number' && typeof l.id === 'string' && typeof l.purpose === 'string');
  const isPost = (x: unknown): x is Post => !!x && typeof x === 'object' && typeof (x as Post).caption === 'string' && typeof (x as Post).title === 'string' && Array.isArray((x as Post).hashtags);

  return {
    name: `Claude (${model}, betaald)`, paid: true,
    async strategy(i, seed) {
      return await ask('Je bent marketingstrateeg voor Mapjesmaker (sorteert foto\'s en video\'s vanzelf in mappen, alles blijft op het eigen apparaat). Geef JSON met audience, goal, tone (rustig|energiek|speels), hookStyle, keyMessage, cta, notes.', i, isStrategy) ?? localProvider.strategy(i, seed);
    },
    async script(i, seed) {
      const s = await ask('Schrijf een kort TikTok-script voor Mapjesmaker. Gebruik exact de beats uit het plan. Geef JSON {title, format, lines:[{id, purpose, short, text, seconds}], totalSeconds, wordCount}. Maak geen claims die niet kloppen en noem geen andere merken.', i, isScript);
      if (!s) return localProvider.script(i, seed);
      s.format = i.plan.format; s.totalSeconds = s.lines.reduce((a, l) => a + l.seconds, 0);
      s.wordCount = s.lines.reduce((a, l) => a + l.text.split(/\s+/).filter(Boolean).length, 0);
      return s;
    },
    async post(i, seed) {
      return await ask('Schrijf een TikTok-bijschrift (max 200 tekens) en 3 tot 5 hashtags voor deze video. Geef JSON {title, caption, hashtags}.', i, isPost) ?? localProvider.post(i, seed);
    },
  };
}
