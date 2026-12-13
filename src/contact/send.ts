/** What the message is about; it only ends up in the mail's title so the inbox is easy to sort. */
export const TOPICS: ReadonlyArray<readonly [id: string, label: string]> = [
  ['vraag', 'Een vraag'], ['fout', 'Iets werkt niet'], ['idee', 'Een idee of suggestie'], ['samenwerking', 'Samenwerking'], ['anders', 'Anders'],
];
export interface Message { name: string; email: string; text: string; topic?: string; /** Hidden field: only bots fill it in. */ trap?: string }
export type SendResult = { ok: true } | { ok: false; reason: 'invalid' | 'too-soon' | 'off' | 'failed'; hint: string };

const MIN_GAP_MS = 30_000;
const MAX_TEXT = 3000;
const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
let lastSent = 0;

const subjectFor = (topic?: string) => {
  const label = TOPICS.find(([id]) => id === topic)?.[1];
  return label ? `Bericht via Mapjesmaker: ${label}` : 'Bericht via Mapjesmaker';
};

export function validate(m: Message): string | null {
  if (m.text.trim().length < 5) return 'Schrijf een bericht van minstens een paar woorden.';
  if (m.text.length > MAX_TEXT) return `Het bericht is te lang (maximaal ${MAX_TEXT} tekens).`;
  if (m.email.trim() && !looksLikeEmail(m.email.trim())) return 'Dit e-mailadres klopt niet. Laat het leeg als je geen antwoord wilt.';
  return null;
}

/** Only what the person types here is sent; never any photo or file name from a sorting. */
export async function sendMessage(m: Message, key: string, endpoint: string, now = Date.now(), doFetch: typeof fetch = fetch): Promise<SendResult> {
  if (!key) return { ok: false, reason: 'off', hint: 'Berichten achterlaten staat nog niet aan.' };
  const bad = validate(m);
  if (bad) return { ok: false, reason: 'invalid', hint: bad };
  if (m.trap) return { ok: true }; // a bot: pretend it worked, send nothing
  if (now - lastSent < MIN_GAP_MS) return { ok: false, reason: 'too-soon', hint: 'Je hebt net al een bericht gestuurd. Wacht even en probeer het opnieuw.' };
  try {
    const res = await doFetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ access_key: key, subject: subjectFor(m.topic), name: m.name.trim() || 'Anoniem', email: m.email.trim() || undefined, message: m.text.trim() }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = await res.json().catch(() => null) as { success?: boolean } | null;
    if (!res.ok || !body?.success) throw new Error('rejected');
    lastSent = now;
    return { ok: true };
  } catch {
    return { ok: false, reason: 'failed', hint: 'Het bericht is niet verstuurd. Controleer je internetverbinding en probeer het opnieuw. Je tekst staat er nog.' };
  }
}
export const resetSendLimit = () => { lastSent = 0; };
