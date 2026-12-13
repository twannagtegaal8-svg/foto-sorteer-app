import { resetSendLimit, sendMessage, validate } from '../../src/contact/send';

const ok = (_url?: unknown, _init?: RequestInit) => Promise.resolve(new Response(JSON.stringify({ success: true }), { status: 200 }));
const msg = { name: 'Sam', email: 'sam@example.nl', text: 'Hallo, een vraag over mappen.' };
beforeEach(resetSendLimit);

test('validatie: te kort, te lang, ongeldig e-mailadres, leeg adres mag', () => {
  expect(validate({ ...msg, text: 'hoi' })).toMatch(/minstens/);
  expect(validate({ ...msg, text: 'x'.repeat(3001) })).toMatch(/te lang/);
  expect(validate({ ...msg, email: 'geen-adres' })).toMatch(/klopt niet/);
  expect(validate({ ...msg, email: '' })).toBeNull();
});
test('zonder sleutel wordt er niets verstuurd', async () => {
  const f = vi.fn(ok);
  expect(await sendMessage(msg, '', 'https://x', 1e6, f as unknown as typeof fetch)).toMatchObject({ ok: false, reason: 'off' });
  expect(f).not.toHaveBeenCalled();
});
test('verstuurt alleen naam, e-mail en tekst', async () => {
  const f = vi.fn(ok);
  expect(await sendMessage(msg, 'KEY', 'https://x', 1e6, f as unknown as typeof fetch)).toEqual({ ok: true });
  const body = JSON.parse(f.mock.calls[0][1]!.body as string);
  expect(Object.keys(body).sort()).toEqual(['access_key', 'email', 'message', 'name', 'subject']);
});
test('een bot (verborgen veld ingevuld) krijgt "ok" maar er wordt niets verstuurd', async () => {
  const f = vi.fn(ok);
  expect(await sendMessage({ ...msg, trap: 'spam' }, 'KEY', 'https://x', 1e6, f as unknown as typeof fetch)).toEqual({ ok: true });
  expect(f).not.toHaveBeenCalled();
});
test('tweede bericht binnen 30 seconden wordt tegengehouden', async () => {
  const f = vi.fn(ok);
  await sendMessage(msg, 'KEY', 'https://x', 1e6, f as unknown as typeof fetch);
  expect(await sendMessage(msg, 'KEY', 'https://x', 1e6 + 5000, f as unknown as typeof fetch)).toMatchObject({ reason: 'too-soon' });
  expect(await sendMessage(msg, 'KEY', 'https://x', 1e6 + 31000, f as unknown as typeof fetch)).toEqual({ ok: true });
});
test('netwerkfout of afwijzing geeft een duidelijke melding', async () => {
  expect(await sendMessage(msg, 'KEY', 'https://x', 1e6, (() => Promise.reject(new Error('net'))) as unknown as typeof fetch)).toMatchObject({ reason: 'failed' });
  expect(await sendMessage(msg, 'KEY', 'https://x', 1e6, (() => Promise.resolve(new Response('{"success":false}', { status: 400 }))) as unknown as typeof fetch)).toMatchObject({ reason: 'failed' });
});
test('gekozen onderwerp komt in de mailtitel, niet in een extra veld', async () => {
  const f = vi.fn(ok);
  await sendMessage({ ...msg, topic: 'fout' }, 'KEY', 'https://x', 1e6, f as unknown as typeof fetch);
  const body = JSON.parse(f.mock.calls[0][1]!.body as string);
  expect(body.subject).toBe('Bericht via Mapjesmaker: Iets werkt niet');
  expect(Object.keys(body).sort()).toEqual(['access_key', 'email', 'message', 'name', 'subject']);
});
test('zonder of met onbekend onderwerp blijft de mailtitel gewoon', async () => {
  for (const topic of [undefined, '', 'rommel']) {
    const f = vi.fn(ok); resetSendLimit();
    await sendMessage({ ...msg, topic }, 'KEY', 'https://x', 1e6, f as unknown as typeof fetch);
    expect(JSON.parse(f.mock.calls[0][1]!.body as string).subject).toBe('Bericht via Mapjesmaker');
  }
});
