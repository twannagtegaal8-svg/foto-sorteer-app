import { CONTACT_ACCESS_KEY, CONTACT_ENDPOINT } from '../../contact/config';
import { sendMessage, TOPICS } from '../../contact/send';
import { h } from '../dom';

export const contactEnabled = () => !!CONTACT_ACCESS_KEY;

export function contactTab(): HTMLElement {
  if (!contactEnabled()) return h('div', { class: 'page tabpage' }, h('h1', {}, 'Contact'), h('p', { class: 'muted' }, 'Contact opnemen kan hier binnenkort.'));
  const name = h('input', { type: 'text', id: 'c-name', autocomplete: 'name', maxlength: '80' });
  const email = h('input', { type: 'text', id: 'c-mail', inputmode: 'email', autocomplete: 'email', maxlength: '120', autocapitalize: 'off' });
  const topic = h('select', { id: 'c-topic' }, h('option', { value: '' }, 'Kies een onderwerp'), ...TOPICS.map(([id, label]) => h('option', { value: id }, label)));
  const text = h('textarea', { id: 'c-text', rows: '7', maxlength: '3000', required: 'true' });
  const trap = h('input', { type: 'text', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true', class: 'trap', name: 'website' });
  const status = h('p', { class: 'form-status', role: 'status' });
  const send = h('button', { type: 'submit', class: 'btn primary lg' }, 'Verstuur bericht');
  const form = h('form', { class: 'contact', novalidate: 'true' },
    h('label', { for: 'c-name' }, 'Je naam (mag leeg)'), name,
    h('label', { for: 'c-mail' }, 'Je e-mailadres (alleen als je antwoord wilt)'), email,
    h('label', { for: 'c-topic' }, 'Waar gaat het over? (mag leeg)'), topic,
    h('label', { for: 'c-text' }, 'Je bericht'), text, trap, send, status);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    send.disabled = true; status.className = 'form-status'; status.textContent = 'Versturen…';
    const r = await sendMessage({ name: name.value, email: email.value, text: text.value, topic: topic.value, trap: trap.value }, CONTACT_ACCESS_KEY, CONTACT_ENDPOINT);
    send.disabled = false;
    if (r.ok) { text.value = ''; status.className = 'form-status ok'; status.textContent = 'Bedankt! Je bericht is verstuurd.'; }
    else { status.className = 'form-status bad'; status.textContent = r.hint; }
  });
  return h('div', { class: 'page tabpage' },
    h('h1', {}, 'Contact'),
    h('p', { class: 'lead' }, 'Een vraag, een foutje of een idee? Laat hier een bericht achter. Het wordt gelezen en je krijgt antwoord als je een e-mailadres invult.'),
    h('div', { class: 'banner' }, h('p', {}, 'Alleen wat je hier typt wordt verstuurd, via de dienst Web3Forms, naar het team van Mapjesmaker. Je foto’s, video’s en sorteringen blijven op je eigen apparaat.')),
    form);
}
