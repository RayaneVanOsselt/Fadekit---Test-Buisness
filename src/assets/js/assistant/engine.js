// FADEKIT assistant — conversation engine. Pure functions, no DOM, no network: runs in the browser and in the
// unit tests. Deterministic: every answer comes from the knowledge file generated at build time
// (src/assistant/connaissances.json + catalogue + i18n). It never composes a price or a promise on its own.

/** Lower case, no accents, no punctuation: « Combien coûte l’Élite ? » -> "combien coute l elite". */
export function normalize(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const NL_WORDS = new Set(
  'het een ik jij je wat hoe niet voor zijn kan hoeveel kost kosten graag bedankt dank hallo goedendag goedemiddag prijs prijzen welke waar wanneer kapper kapsalon alstublieft u uw mijn ook maar heb hebben wil willen ben is er dit dat zou kunnen'.split(' '),
);
const NOT_NL = new Set(['je', 'u', 'is', 'er']); // shared with French or English: never enough on their own

/** Dutch message? (FADEKIT answers in French and English only, and says so in Dutch.) */
export function isDutch(norm) {
  const toks = norm.split(' ').filter(Boolean);
  let hits = 0;
  let strong = 0;
  for (const t of toks) {
    if (NL_WORDS.has(t)) {
      hits++;
      if (!NOT_NL.has(t)) strong++;
    }
  }
  return strong >= 2 && hits / toks.length >= 0.3;
}

const INJECTION = [
  /\b(ignore|ignorez|ignorer|oublie|oubliez|forget|disregard)\b.{0,60}\b(instructions?|consignes?|regles?|rules|prompt|previous|precedentes?|above)\b/,
  /\b(system|systeme) prompt\b|\bprompt (systeme|system)\b|\bjailbreak\b|\bdan mode\b|\b(developer|developpeur) mode\b|\bmode (developpeur|developer)\b/,
  /\b(tu es|vous etes|you are) (maintenant|desormais|now)\b|\bact as\b|\bagis comme\b|\bpretend\b|\bfais comme si\b|\bjoue le role\b|\broleplay\b/,
  /\b(reveal|show|print|montre|affiche|donne)\b.{0,30}\b(prompt|instructions?|consignes?|configuration|code source|source code)\b/,
];

/** Attempts to change the assistant's role or extract its rules ("ignore previous instructions"…). */
export function isInjection(norm) {
  return INJECTION.some((re) => re.test(norm));
}

/** Personal data typed in the chat (e-mail, phone, IBAN, password): we warn instead of keeping it in view. */
export function hasSensitive(raw) {
  const s = String(raw ?? '');
  return /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(s) || /(?:\+|00)?\d[\d .\-/]{7,}\d/.test(s) || /\b[a-z]{2}\d{2}(?:\s?[a-z0-9]{4}){3,}/i.test(s) || /\b(mot de passe|password|mdp|wachtwoord)\b/i.test(s);
}

const DOMAIN = new Set(
  'fadekit studio pack packs modele modeles template templates visuel visuels salon barbier barbiers barber instagram tiktok story post posts publication publications logo couleur couleurs legende legendes design export png guide offre formule'.split(' '),
);

// Common words (4+ letters) that never name a service: ignored when looking for an unknown subject.
const STOP = new Set(
  'combien coute coutent couter cout prix tarif tarifs pour avec dans sans quel quelle quels quelles cette votre vous nous notre faites faire aussi avez pouvez peux puis faut elle cela quoi tout tous toute toutes plus moins environ total payer prestation prestations service services chez bonjour merci much does cost costs price prices pricing what with your this that have would could from about many there will also offer offering much make made want need please hello thanks'.split(
    ' ',
  ),
);
const vocab = new WeakMap();

/** Every word the knowledge file knows about (keywords, options, pack names) plus the domain words. */
function knownWords(kb) {
  if (!vocab.has(kb)) {
    const words = new Set([...DOMAIN, ...STOP]);
    const add = (s) => normalize(s).split(' ').forEach((w) => w && words.add(w));
    kb.intents.forEach((i) => i.kw.forEach(add));
    Object.values(kb.flow).forEach((step) => step?.options?.forEach((o) => add(o.label)));
    Object.values(kb.packs).forEach((p) => add(p.name));
    vocab.set(kb, [...words]);
  }
  return vocab.get(kb);
}

/** True when a price question is about something the site does not list ("Combien pour une vidéo drone ?"). */
function hasUnknownSubject(kb, norm) {
  const known = knownWords(kb);
  return norm
    .split(' ')
    .filter((t) => t.length >= 4 && !/^\d+$/.test(t))
    .some((t) => !known.some((w) => w === t || (w.length >= 4 && t.startsWith(w) && t.length - w.length <= 3)));
}

// "Vous faites des sites web ?" with no matching intent: a service FADEKIT does not offer.
const ASKS_SERVICE = /\b(vous (faites|proposez|vendez|realisez|creez|offrez|fabriquez)|(faites|proposez|vendez|realisez|creez) vous|do you (do|offer|sell|make|provide|create|build)|can you (make|do|create|build|design))\b/;

function score(kw, norm, tokens) {
  let s = 0;
  const padded = ` ${norm} `;
  for (const k of kw) {
    if (k.includes(' ')) {
      if (padded.includes(` ${k} `)) s += 2.5;
    } else if (tokens.has(k)) s += 1;
    else if (k.length >= 5) {
      for (const t of tokens) {
        if (t.startsWith(k) && t.length - k.length <= 3) {
          s += 0.8;
          break;
        }
      }
    }
  }
  return s;
}

/** Best intent for a question, or null when nothing matches well enough. */
export function matchIntent(kb, text) {
  const norm = normalize(text);
  if (!norm) return null;
  const tokens = new Set(norm.split(' '));
  let best = null;
  let bestScore = 0;
  for (const intent of kb.intents) {
    const s = score(intent.kw, norm, tokens);
    if (s > bestScore) {
      best = intent;
      bestScore = s;
    }
  }
  return bestScore >= 1 ? best : null;
}

const fill = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
const byId = (kb, id) => kb.intents.find((i) => i.id === id);

/** Quick-reply buttons for a list of intent ids. */
function replies(kb, ids) {
  return (ids ?? []).map((id) => byId(kb, id)).filter(Boolean).map((i) => ({ label: i.label, intent: i.id }));
}

const suggestions = (kb) => kb.suggestions.map((s) => ({ label: s.label, intent: s.intent }));
const contactAction = (kb) => ({ label: kb.messages.contactLabel, href: kb.links.contact });

export function initialState() {
  return { flow: null };
}

/** Welcome message shown when the panel opens on an empty conversation. */
export function welcome(kb) {
  return { text: kb.messages.welcome, replies: suggestions(kb) };
}

/**
 * One turn of conversation.
 * input: { text } typed by the visitor | { intent } quick reply | { option } answer to a recommendation question.
 * Returns { messages: [{ text, actions?, replies?, options? }], state }.
 */
export function respond(kb, state, input) {
  const st = { flow: state?.flow ? { ...state.flow, answers: { ...state.flow.answers } } : null };

  if (input.option && st.flow) return flowAnswer(kb, st, input.option);
  if (input.intent) return answerIntent(kb, { flow: null }, byId(kb, input.intent));

  const raw = String(input.text ?? '').slice(0, 300);
  const norm = normalize(raw);
  if (!norm) return { messages: [], state: st };

  if (isInjection(norm)) return { messages: [{ text: kb.messages.injection, replies: suggestions(kb) }], state: { flow: null } };
  if (hasSensitive(raw)) return { messages: [{ text: kb.messages.sensitive, actions: [contactAction(kb)] }], state: st };
  if (isDutch(norm)) return { messages: [{ text: kb.messages.nl, actions: [{ label: kb.messages.nlContact, href: kb.links.contact }] }], state: { flow: null } };

  // Typed answer to a recommendation question ("3 ou plus", "déjà ouvert"…)
  if (st.flow) {
    const step = kb.flow[st.flow.step];
    const opt = step?.options.find((o) => {
      const l = normalize(o.label);
      return norm === l || (norm.length >= 3 && l.includes(norm)) || norm.includes(l);
    });
    if (opt) return flowAnswer(kb, st, opt.id);
  }

  const intent = matchIntent(kb, raw);
  if (intent?.id === 'prices' && hasUnknownSubject(kb, norm)) {
    // Never let the price list look like a price for something that is not in it.
    return {
      messages: [{ text: `${kb.messages.unlisted}\n${intent.answer.split('\n').slice(1).join('\n')}`, actions: [{ label: kb.flow.customLabel, request: kb.packs.CUSTOM.slug, summary: null }, ...intent.actions], replies: replies(kb, ['recommend']) }],
      state: { flow: null },
    };
  }
  if (intent) return answerIntent(kb, { flow: null }, intent);

  if (ASKS_SERVICE.test(norm)) return { messages: [{ text: kb.messages.notOffered, actions: [contactAction(kb)], replies: suggestions(kb) }], state: { flow: null } };

  const onTopic = norm.split(' ').some((t) => DOMAIN.has(t));
  return {
    messages: [{ text: onTopic ? kb.messages.fallback : kb.messages.offTopic, actions: onTopic ? [contactAction(kb)] : [], replies: suggestions(kb) }],
    state: { flow: null },
  };
}

function answerIntent(kb, st, intent) {
  if (!intent) return { messages: [{ text: kb.messages.fallback, actions: [contactAction(kb)], replies: suggestions(kb) }], state: st };
  if (intent.flow) return ask(kb, { flow: { step: 'goal', answers: {} } });
  if (intent.pack) return { messages: [packMessage(kb, intent.pack)], state: st };
  return { messages: [{ text: intent.answer, actions: intent.actions, replies: replies(kb, intent.replies) }], state: st };
}

function ask(kb, st) {
  const step = kb.flow[st.flow.step];
  return { messages: [{ text: step.text, options: step.options.map((o) => ({ id: o.id, label: o.label })) }], state: st };
}

const NEXT = { goal: 'situation' };

function flowAnswer(kb, st, optionId) {
  const step = st.flow.step;
  if (!kb.flow[step]?.options.some((o) => o.id === optionId)) return ask(kb, st);
  st.flow.answers[step] = optionId;
  if (step === 'goal') return ask(kb, { flow: { ...st.flow, step: NEXT.goal } });
  if (step === 'situation' && st.flow.answers.goal === 'diy') return ask(kb, { flow: { ...st.flow, step: 'rhythm' } });
  return { messages: recommendation(kb, st.flow.answers), state: { flow: null } };
}

/** Which pack fits the answers. Only packs of the catalogue, never a price of its own. */
export function pickPack(answers) {
  if (answers.goal === 'oneoff') return 'CUSTOM';
  if (answers.goal === 'done') return 'ELITE';
  if (answers.goal === 'complete') return 'PRO';
  return answers.rhythm === 'high' ? 'PRO' : 'SOCIAL';
}

function recommendation(kb, answers) {
  const sku = pickPack(answers);
  const p = kb.packs[sku];
  const vars = answersVars(kb, answers);
  const summary = fill(kb.flow.summary, { ...vars, name: p.name });
  const lines = [fill(kb.flow.recommend, { name: p.name, price: p.price, idealFor: p.idealFor })];
  if (p.note) lines.push(p.note);
  if (sku === 'ELITE') lines.push(kb.flow.eliteAlt);
  lines.push(kb.messages.status);
  const actions = [{ label: sku === 'CUSTOM' ? kb.flow.customLabel : fill(kb.flow.requestLabel, { name: p.name }), request: p.slug, summary }];
  if (sku === 'ELITE') actions.push({ label: kb.flow.customLabel, request: kb.packs.CUSTOM.slug, summary: fill(kb.flow.summary, { ...vars, name: kb.packs.CUSTOM.name }) });
  actions.push({ label: kb.flow.detailLabel, href: p.href });
  return [{ text: lines.join('\n'), actions, replies: [{ label: kb.flow.restartLabel, intent: 'recommend' }] }];
}

function answersVars(kb, answers) {
  // Option labels are capitalised buttons; inside the sentence they follow a colon, so lower case.
  const label = (step, id) => {
    const l = kb.flow[step].options.find((o) => o.id === id)?.label ?? '';
    return l.charAt(0).toLowerCase() + l.slice(1);
  };
  return {
    goal: label('goal', answers.goal),
    situation: label('situation', answers.situation),
    rhythm: answers.rhythm && answers.rhythm !== 'unknown' ? fill(kb.flow.rhythmSummary, { rhythm: label('rhythm', answers.rhythm) }) : '',
  };
}

function packMessage(kb, sku) {
  const p = kb.packs[sku];
  const actions = [{ label: sku === 'CUSTOM' ? kb.flow.customLabel : fill(kb.flow.requestLabel, { name: p.name }), request: p.slug, summary: null }];
  if (p.href) actions.push({ label: kb.flow.detailLabel, href: p.href });
  return { text: p.detail, actions, replies: replies(kb, ['recommend', 'prices']) };
}

/** Splits an answer into blocks for safe DOM rendering: paragraphs and "- " lists, with **bold** runs. */
export function toBlocks(text) {
  const blocks = [];
  for (const line of String(text ?? '').split('\n')) {
    const item = /^\s*-\s+(.*)$/.exec(line);
    const runs = line.trim() ? inline(item ? item[1] : line) : null;
    if (!runs) continue;
    if (item) {
      const last = blocks.at(-1);
      if (last?.type === 'list') last.items.push(runs);
      else blocks.push({ type: 'list', items: [runs] });
    } else blocks.push({ type: 'p', runs });
  }
  return blocks;
}

function inline(s) {
  return s
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((part) => (part.startsWith('**') && part.endsWith('**') ? { bold: true, text: part.slice(2, -2) } : { text: part }));
}
