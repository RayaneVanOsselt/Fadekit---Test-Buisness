// Local drafts (text + colours + fonts + format only — never images). Device-only, clearable.
const PREFIX = 'fadekit:draft:';

function store() {
  try {
    const s = window.localStorage;
    const k = '__fk_probe__';
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}

export function loadDraft(id) {
  const s = store();
  if (!s) return null;
  try {
    const raw = s.getItem(PREFIX + id);
    if (!raw) return null;
    const d = JSON.parse(raw);
    return d && d.v === 1 ? d : null;
  } catch {
    return null;
  }
}

export function saveDraft(id, state) {
  const s = store();
  if (!s) return false;
  try {
    const d = { v: 1, values: state.values, colors: state.colors, fonts: state.fonts, format: state.format, savedAt: Date.now() };
    s.setItem(PREFIX + id, JSON.stringify(d));
    return true;
  } catch {
    return false;
  }
}

export function clearDrafts() {
  const s = store();
  if (!s) return 0;
  const keys = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k && k.startsWith(PREFIX)) keys.push(k);
  }
  keys.forEach((k) => s.removeItem(k));
  return keys.length;
}
