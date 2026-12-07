// FADEKIT Studio — deterministic template renderer (Canvas 2D).
// The SAME function draws the on-screen preview, the PNG export and the build-time thumbnails,
// so what you see is exactly what you export. No network, no HTML/SVG execution.
//
// Template = JSON { id, colors, fonts, fields, defaults, layers[] }. Layer coordinates are in
// output pixels (1080 wide) or percentages of the format, with optional per-format overrides (`at`).

export const FORMATS = Object.freeze({
  story: Object.freeze({ w: 1080, h: 1920 }),
  square: Object.freeze({ w: 1080, h: 1080 }),
  portrait: Object.freeze({ w: 1080, h: 1350 }),
});

/** Areas covered by Instagram/TikTok UI on stories (kept free of key text). */
export const SAFE_ZONES = Object.freeze({
  story: { top: 250, bottom: 340 },
  square: { top: 0, bottom: 0 },
  portrait: { top: 0, bottom: 0 },
});

export const FONT_STACKS = Object.freeze({
  'Space Grotesk': '"Space Grotesk", "Helvetica Neue", Arial, sans-serif',
  Manrope: 'Manrope, "Helvetica Neue", Arial, sans-serif',
  Anton: 'Anton, Impact, "Arial Narrow", sans-serif',
  'Bebas Neue': '"Bebas Neue", Impact, "Arial Narrow", sans-serif',
  'Playfair Display': '"Playfair Display", Georgia, "Times New Roman", serif',
});

export const DISPLAY_FONTS = Object.freeze(['Anton', 'Bebas Neue', 'Space Grotesk', 'Playfair Display', 'Manrope']);
export const BODY_FONTS = Object.freeze(['Manrope', 'Space Grotesk', 'Playfair Display']);

/* ------------------------------------------------------------------ colour */

function hexToRgb(hex) {
  let h = String(hex || '').replace('#', '').trim();
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return { r: 0, g: 0, b: 0 };
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgba({ r, g, b }, a = 1) {
  return `rgba(${r},${g},${b},${a})`;
}

function mix(c1, c2, t) {
  return { r: Math.round(c1.r + (c2.r - c1.r) * t), g: Math.round(c1.g + (c2.g - c1.g) * t), b: Math.round(c1.b + (c2.b - c1.b) * t) };
}

export function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const ch = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

export function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Readable ink (near-black or near-white) for text placed on `hex`. */
export function inkOn(hex) {
  return contrastRatio(hex, '#101110') >= contrastRatio(hex, '#F5F4EE') ? '#101110' : '#F5F4EE';
}

/** Resolve a colour token ($bg, $fg, $accent, $ink, $muted, $line, $bg2, $fgInk) or literal. */
export function color(token, colors, alpha = 1) {
  if (!token || token === 'none' || token === 'transparent') return 'rgba(0,0,0,0)';
  const bg = hexToRgb(colors.bg);
  const fg = hexToRgb(colors.fg);
  const ac = hexToRgb(colors.accent);
  let c;
  let a = alpha;
  switch (token) {
    case '$bg':
      c = bg;
      break;
    case '$fg':
      c = fg;
      break;
    case '$accent':
      c = ac;
      break;
    case '$ink':
      c = hexToRgb(inkOn(colors.accent));
      break;
    case '$fgInk':
      c = hexToRgb(inkOn(colors.fg));
      break;
    case '$muted':
      c = fg;
      a *= 0.66;
      break;
    case '$line':
      c = fg;
      a *= 0.2;
      break;
    case '$bg2':
      c = mix(bg, fg, 0.08);
      break;
    case '$bg3':
      c = mix(bg, fg, 0.16);
      break;
    case '$accentSoft':
      c = mix(bg, ac, 0.18);
      break;
    default:
      if (/^#[0-9a-fA-F]{3,6}$/.test(token)) c = hexToRgb(token);
      else return token; // already a CSS colour string
  }
  return rgba(c, a);
}

/* ------------------------------------------------------------------ geometry */

function dim(v, total) {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  if (s.endsWith('%')) return (parseFloat(s) / 100) * total;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

/** Resolve {x,y,w,h,r,b} (px or %) into absolute {x,y,w,h}. */
export function resolveBox(b = {}, W, H) {
  const x0 = dim(b.x, W);
  const y0 = dim(b.y, H);
  let w = dim(b.w, W);
  let h = dim(b.h, H);
  const r = dim(b.r, W);
  const bt = dim(b.b, H);
  let x = x0;
  let y = y0;
  if (x == null) x = r != null && w != null ? W - r - w : 0;
  if (y == null) y = bt != null && h != null ? H - bt - h : 0;
  if (w == null) w = W - x - (r ?? 0);
  if (h == null) h = H - y - (bt ?? 0);
  return { x, y, w: Math.max(0, w), h: Math.max(0, h) };
}

/** Merge per-format overrides into a layer. */
export function layerFor(layer, format) {
  const o = layer.at?.[format];
  if (!o) return layer;
  return { ...layer, ...o, box: { ...(layer.box || {}), ...(o.box || {}) } };
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Array.isArray(r) ? r : [r, r, r, r];
  const m = Math.min(w, h) / 2;
  const [tl, tr, br, bl] = rr.map((v) => Math.max(0, Math.min(m, v || 0)));
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
  ctx.lineTo(x, y + tl);
  ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();
}

function shapePath(ctx, shape, bx, radius) {
  const { x, y, w, h } = bx;
  if (shape === 'circle') {
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.closePath();
  } else if (shape === 'arch') {
    const r = w / 2;
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + r);
    ctx.arc(x + r, y + r, r, Math.PI, 0);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  } else {
    roundRectPath(ctx, x, y, w, h, radius || 0);
  }
}

function fillStyleFor(ctx, L, bx, colors) {
  if (L.gradient) {
    const g = L.gradient;
    const ang = ((g.angle ?? 180) - 90) * (Math.PI / 180);
    const cx = bx.x + bx.w / 2;
    const cy = bx.y + bx.h / 2;
    const len = (Math.abs(bx.w * Math.cos(ang)) + Math.abs(bx.h * Math.sin(ang))) / 2;
    const grad = ctx.createLinearGradient(cx - Math.cos(ang) * len, cy - Math.sin(ang) * len, cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
    for (const [stop, tok, a] of g.stops) grad.addColorStop(stop, color(tok, colors, a ?? 1));
    return grad;
  }
  return color(L.fill, colors, L.fillAlpha ?? 1);
}

/* ------------------------------------------------------------------ text */

function fontString(L, size, state) {
  const fam = resolveFamily(L.font, state);
  return `${L.italic ? 'italic ' : ''}${L.weight ?? 700} ${size}px ${FONT_STACKS[fam] ?? FONT_STACKS.Manrope}`;
}

export function resolveFamily(font, state) {
  if (font === 'display' || !font) return state.fonts?.display ?? 'Space Grotesk';
  if (font === 'body') return state.fonts?.body ?? 'Manrope';
  return font;
}

function measure(ctx, s, ls) {
  const w = ctx.measureText(s).width;
  return ls ? w + ls * Math.max(0, [...s].length - 1) : w;
}

/** Greedy word wrap honouring explicit newlines; breaks overlong words by characters. */
export function wrapText(ctx, text, maxW, ls = 0) {
  const out = [];
  out.broken = false; // true when a word had to be split across lines
  for (const para of String(text).split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push('');
      continue;
    }
    let line = '';
    for (let word of words) {
      const probe = line ? `${line} ${word}` : word;
      if (measure(ctx, probe, ls) <= maxW) {
        line = probe;
        continue;
      }
      if (line) out.push(line);
      line = '';
      while (measure(ctx, word, ls) > maxW && [...word].length > 1) {
        out.broken = true;
        const chars = [...word];
        let cut = chars.length - 1;
        while (cut > 1 && measure(ctx, chars.slice(0, cut).join(''), ls) > maxW) cut--;
        out.push(chars.slice(0, cut).join(''));
        word = chars.slice(cut).join('');
      }
      line = word;
    }
    out.push(line);
  }
  return out;
}

function ellipsize(ctx, s, maxW, ls) {
  if (measure(ctx, s, ls) <= maxW) return s;
  const chars = [...s];
  while (chars.length && measure(ctx, chars.join('') + '…', ls) > maxW) chars.pop();
  return chars.join('').trimEnd() + '…';
}

function drawLine(ctx, s, x, y, ls, align, mode) {
  if (!ls) {
    if (mode !== 'fill') ctx.strokeText(s, x, y);
    if (mode !== 'stroke') ctx.fillText(s, x, y);
    return;
  }
  const total = measure(ctx, s, ls);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  const saved = ctx.textAlign;
  ctx.textAlign = 'left';
  for (const ch of s) {
    if (mode !== 'fill') ctx.strokeText(ch, cx, y);
    if (mode !== 'stroke') ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + ls;
  }
  ctx.textAlign = saved;
}

/** Layout text inside a box, shrinking from `size` to `min` until it fits. */
export function fitText(ctx, L, str, bx, state) {
  const pad = L.pad ?? 0;
  const maxW = Math.max(10, bx.w - pad * 2);
  const maxH = Math.max(10, bx.h - pad * 2);
  const maxLines = L.lines ?? 3;
  const lh = L.lh ?? 1.1;
  const max = L.size ?? 64;
  const min = Math.min(max, L.min ?? Math.round(max * 0.55));
  const step = Math.max(1, (max - min) / 18);
  let size = max;
  let lines = [];
  let fits = false;
  for (; size >= min - 0.01; size -= step) {
    ctx.font = fontString(L, size, state);
    const ls = (L.ls ?? 0) * size;
    lines = wrapText(ctx, str, maxW, ls);
    // A size that splits a word in the middle is not a fit: keep shrinking
    if (!lines.broken && lines.length <= maxLines && lines.length * size * lh <= maxH + 0.5) {
      fits = true;
      break;
    }
  }
  if (!fits) {
    size = min;
    ctx.font = fontString(L, size, state);
    const ls = (L.ls ?? 0) * size;
    lines = wrapText(ctx, str, maxW, ls);
    const allowed = Math.max(1, Math.min(maxLines, Math.floor((maxH + 0.5) / (size * lh))));
    if (lines.length > allowed) {
      lines = lines.slice(0, allowed);
      lines[allowed - 1] = ellipsize(ctx, `${lines[allowed - 1].replace(/…$/, '')}…`, maxW, ls);
    }
  }
  return { size, lines, fits, lh, ls: (L.ls ?? 0) * size, pad };
}

function fieldValue(L, state) {
  let s = L.text != null ? L.text : (state.values?.[L.field] ?? '');
  s = String(s);
  if (!s.trim()) return '';
  if (L.prefix) s = L.prefix + s;
  if (L.suffix) s = s + L.suffix;
  if (L.upper) s = s.toLocaleUpperCase(state.lang === 'en' ? 'en' : 'fr');
  return s;
}

function drawTextLayer(ctx, L, bx, state, report) {
  const str = fieldValue(L, state);
  if (!str) return;
  const t = fitText(ctx, L, str, bx, state);
  if (!t.fits && L.field) report.overflow.add(L.field);
  ctx.font = fontString(L, t.size, state);
  const m = ctx.measureText('HÉgjÀ');
  const asc = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent ?? t.size * 0.8;
  const desc = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent ?? t.size * 0.2;
  const lineH = t.size * t.lh;
  const blockH = t.lines.length * lineH;
  const innerY = bx.y + t.pad;
  const innerH = bx.h - t.pad * 2;
  let top = innerY;
  if (L.valign === 'middle') top = innerY + (innerH - blockH) / 2;
  else if (L.valign === 'bottom') top = innerY + innerH - blockH;
  const align = L.align ?? 'left';
  const xFor = () => (align === 'center' ? bx.x + bx.w / 2 : align === 'right' ? bx.x + bx.w - t.pad : bx.x + t.pad);

  // Optional pill/plate behind the text block
  if (L.bg) {
    const widest = Math.max(...t.lines.map((s) => measure(ctx, s, t.ls)));
    const pw = widest + (L.bgPadX ?? t.size * 0.6) * 2;
    const ph = blockH + (L.bgPadY ?? t.size * 0.25) * 2;
    const px = align === 'center' ? bx.x + (bx.w - pw) / 2 : align === 'right' ? bx.x + bx.w - pw : bx.x;
    const py = top - (L.bgPadY ?? t.size * 0.25);
    ctx.fillStyle = color(L.bg, state.colors, L.bgAlpha ?? 1);
    roundRectPath(ctx, px, py, pw, ph, L.bgRadius ?? ph / 2);
    ctx.fill();
    // Re-centre the text inside the pill horizontally for left/right alignment
    if (align === 'left') bx = { ...bx, x: px + (L.bgPadX ?? t.size * 0.6) - t.pad };
    if (align === 'right') bx = { ...bx, x: bx.x - (L.bgPadX ?? t.size * 0.6) + t.pad };
  }

  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  const mode = L.stroke ? (L.fill === 'none' ? 'stroke' : 'both') : 'fill';
  if (L.stroke) {
    ctx.strokeStyle = color(L.stroke, state.colors, L.strokeAlpha ?? 1);
    ctx.lineWidth = L.sw ?? Math.max(2, t.size * 0.025);
    ctx.lineJoin = 'round';
  }
  ctx.fillStyle = color(L.color ?? '$fg', state.colors, L.colorAlpha ?? 1);
  const x = xFor();
  t.lines.forEach((line, i) => {
    const baseline = top + i * lineH + (lineH - (asc + desc)) / 2 + asc;
    drawLine(ctx, line, x, baseline, t.ls, align, mode);
  });
}

/* ------------------------------------------------------------------ lists */

/** Parse "Label | Price" lines (also accepts " — " / " - " separators). */
export function parseList(raw, max = 12) {
  return String(raw || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, max)
    .map((l) => {
      const parts = l.split(/\s*\|\s*|\s+—\s+|\s+-\s+/);
      return { label: (parts[0] ?? '').trim(), value: parts.slice(1).join(' ').trim() };
    });
}

function drawList(ctx, L, bx, state, report) {
  const items = parseList(state.values?.[L.field], L.max ?? 8);
  if (!items.length) return;
  const style = L.style ?? 'menu';
  const colors = state.colors;
  const up = (s) => (L.upper ? s.toLocaleUpperCase(state.lang === 'en' ? 'en' : 'fr') : s);

  if (style === 'chips') {
    const size = L.size ?? 46;
    const padX = size * 0.62;
    const h = size * 1.9;
    const gap = L.gap ?? size * 0.4;
    ctx.font = fontString(L, size, state);
    let x = bx.x;
    let y = bx.y;
    const rows = [];
    let row = [];
    for (const it of items) {
      const label = up(it.value ? `${it.label} ${it.value}` : it.label);
      const w = Math.min(bx.w, measure(ctx, label, 0) + padX * 2);
      if (x + w > bx.x + bx.w + 0.5 && row.length) {
        rows.push(row);
        row = [];
        x = bx.x;
        y += h + gap;
      }
      row.push({ label, x, y, w });
      x += w + gap;
    }
    if (row.length) rows.push(row);
    const totalH = rows.length * h + (rows.length - 1) * gap;
    if (totalH > bx.h + 1) report.overflow.add(L.field);
    const align = L.align ?? 'left';
    rows.forEach((r) => {
      const rowW = r[r.length - 1].x + r[r.length - 1].w - bx.x;
      const shift = align === 'center' ? (bx.w - rowW) / 2 : 0;
      for (const c of r) {
        if (c.y + h > bx.y + bx.h + 1) continue;
        roundRectPath(ctx, c.x + shift, c.y, c.w, h, h / 2);
        if (L.chipStroke) {
          ctx.strokeStyle = color(L.chipStroke, colors);
          ctx.lineWidth = 3;
          ctx.stroke();
        } else {
          ctx.fillStyle = color(L.chipFill ?? '$accent', colors);
          ctx.fill();
        }
        ctx.fillStyle = color(L.color ?? (L.chipStroke ? '$fg' : '$ink'), colors);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ellipsize(ctx, c.label, c.w - padX * 1.2, 0), c.x + shift + c.w / 2, c.y + h / 2 + size * 0.04);
      }
    });
    return;
  }

  // Row-based styles: menu (dotted leader), rows (separator lines), steps (numbered)
  const n = items.length;
  const rowGap = L.rowGap ?? 0;
  const rowH = Math.min(L.rowMax ?? 140, (bx.h - rowGap * (n - 1)) / n);
  const size = Math.min(L.size ?? 48, rowH * 0.5);
  const valueSize = Math.min(L.valueSize ?? size, rowH * 0.55);
  let y = bx.y;
  if (L.valign === 'middle') y = bx.y + (bx.h - (rowH * n + rowGap * (n - 1))) / 2;
  items.forEach((it, i) => {
    const cy = y + rowH / 2;
    ctx.textBaseline = 'middle';
    let labelX = bx.x;
    if (style === 'steps') {
      const num = String(i + 1).padStart(2, '0');
      ctx.font = fontString({ ...L, font: L.numFont ?? 'display', weight: 700 }, size * 1.05, state);
      ctx.fillStyle = color(L.numColor ?? '$accent', colors);
      ctx.textAlign = 'left';
      ctx.fillText(num, bx.x, cy);
      labelX = bx.x + size * 1.9;
    }
    // value (price) on the right
    let valueW = 0;
    if (it.value && style !== 'steps') {
      ctx.font = fontString({ ...L, font: L.valueFont ?? L.font, weight: L.valueWeight ?? 700 }, valueSize, state);
      ctx.fillStyle = color(L.valueColor ?? '$accent', colors);
      ctx.textAlign = 'right';
      const v = up(it.value);
      valueW = measure(ctx, v, 0);
      ctx.fillText(v, bx.x + bx.w, cy);
    }
    ctx.font = fontString(L, size, state);
    ctx.fillStyle = color(L.color ?? '$fg', colors);
    ctx.textAlign = 'left';
    const labelMax = bx.x + bx.w - labelX - (valueW ? valueW + size * 0.8 : 0);
    const raw = up(style === 'steps' && it.value ? `${it.label} ${it.value}` : it.label);
    const label = ellipsize(ctx, raw, labelMax, 0);
    if (label !== raw) report.overflow.add(L.field);
    ctx.fillText(label, labelX, cy);
    if (style === 'menu' && it.value) {
      const lw = measure(ctx, label, 0);
      const x1 = labelX + lw + size * 0.35;
      const x2 = bx.x + bx.w - valueW - size * 0.35;
      if (x2 - x1 > size) {
        ctx.save();
        ctx.strokeStyle = color('$fg', colors, 0.35);
        ctx.lineWidth = Math.max(2, size * 0.06);
        ctx.setLineDash([2, size * 0.28]);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, cy + size * 0.22);
        ctx.lineTo(x2, cy + size * 0.22);
        ctx.stroke();
        ctx.restore();
      }
    }
    if ((style === 'rows' || L.separators) && i < n - 1) {
      ctx.fillStyle = color('$line', colors);
      ctx.fillRect(bx.x, y + rowH + rowGap / 2 - 1, bx.w, 2);
    }
    y += rowH + rowGap;
  });
}

/* ------------------------------------------------------------------ images */

const monoCache = new WeakMap();

function monoVersion(src) {
  if (monoCache.has(src)) return monoCache.get(src);
  const w = src.width;
  const h = src.height;
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  const data = g.getImageData(0, 0, w, h);
  const d = data.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.min(255, (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2] - 128) * 1.12 + 128);
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  g.putImageData(data, 0, 0);
  monoCache.set(src, c);
  return c;
}

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function initials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return '';
  const first = [...parts[0]][0] ?? '';
  const second = parts.length > 1 ? ([...parts[parts.length - 1]][0] ?? '') : ([...parts[0]][1] ?? '');
  return (first + second).toLocaleUpperCase('fr');
}

function drawImageLayer(ctx, L, bx, state, report, opts) {
  const img = state.images?.[L.field];
  ctx.save();
  shapePath(ctx, L.shape, bx, L.radius);
  if (img) {
    ctx.clip();
    const src = L.mono ? monoVersion(img) : img;
    const crop = state.crop?.[L.field] ?? { zoom: 1, x: 0.5, y: 0.5 };
    const iw = img.width;
    const ih = img.height;
    if (L.fit === 'contain') {
      const s = Math.min(bx.w / iw, bx.h / ih) * (crop.zoom ?? 1);
      const dw = iw * s;
      const dh = ih * s;
      ctx.drawImage(src, bx.x + (bx.w - dw) / 2, bx.y + (bx.h - dh) / 2, dw, dh);
    } else {
      const s = Math.max(bx.w / iw, bx.h / ih) * Math.max(1, crop.zoom ?? 1);
      const dw = iw * s;
      const dh = ih * s;
      const dx = bx.x - (dw - bx.w) * (crop.x ?? 0.5);
      const dy = bx.y - (dh - bx.h) * (crop.y ?? 0.5);
      ctx.drawImage(src, dx, dy, dw, dh);
    }
    if (L.tint) {
      ctx.fillStyle = color(L.tint, state.colors, L.tintAlpha ?? 0.25);
      ctx.fillRect(bx.x, bx.y, bx.w, bx.h);
    }
  } else if (L.fallback === 'initials') {
    const text = initials(state.values?.salon);
    ctx.fillStyle = color(L.fallbackFill ?? '$accent', state.colors);
    ctx.fill();
    if (text) {
      const size = Math.min(bx.w, bx.h) * 0.38;
      ctx.font = fontString({ font: 'display', weight: 700 }, size, state);
      ctx.fillStyle = color(L.fallbackInk ?? '$ink', state.colors);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx.x + bx.w / 2, bx.y + bx.h / 2 + size * 0.04);
    }
  } else if (L.fallback === 'none') {
    // optional image: draw nothing
  } else {
    // Placeholder: tonal fill + diagonal hatching; labelled only in the editor preview.
    report.missingImages.add(L.field);
    ctx.clip();
    ctx.fillStyle = color('$bg2', state.colors);
    ctx.fillRect(bx.x, bx.y, bx.w, bx.h);
    ctx.strokeStyle = color('$fg', state.colors, 0.07);
    ctx.lineWidth = 6;
    const step = 34;
    ctx.beginPath();
    for (let d = -bx.h; d < bx.w; d += step) {
      ctx.moveTo(bx.x + d, bx.y + bx.h);
      ctx.lineTo(bx.x + d + bx.h, bx.y);
    }
    ctx.stroke();
    if (opts.placeholderLabel) {
      const size = Math.max(22, Math.min(40, bx.w * 0.06));
      ctx.font = fontString({ font: 'Space Grotesk', weight: 700 }, size, state);
      ctx.fillStyle = color('$fg', state.colors, 0.55);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(opts.placeholderLabel, bx.x + bx.w / 2, bx.y + bx.h / 2);
    }
  }
  ctx.restore();
  if (L.stroke) {
    ctx.save();
    shapePath(ctx, L.shape, bx, L.radius);
    ctx.strokeStyle = color(L.stroke, state.colors);
    ctx.lineWidth = L.sw ?? 4;
    ctx.stroke();
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ decor */

function drawFade(ctx, L, bx, colors) {
  const n = L.count ?? 8;
  const vertical = L.dir === 'v';
  const span = vertical ? bx.w : bx.h;
  const maxT = L.max ?? span / n / 1.6;
  const minT = L.min ?? 2;
  const ts = Array.from({ length: n }, (_, i) => Math.max(minT, maxT * (1 - i / n) ** (L.curve ?? 1.25)));
  if (L.reverse) ts.reverse();
  const gap = (span - ts.reduce((a, b) => a + b, 0)) / Math.max(1, n - 1);
  let p = vertical ? bx.x : bx.y;
  ts.forEach((t, i) => {
    const a = (L.alpha ?? 1) * (1 - (L.alphaFade ?? 0.45) * (i / Math.max(1, n - 1)));
    ctx.fillStyle = color(L.fill ?? '$accent', colors, L.reverse ? (L.alpha ?? 1) * (1 - (L.alphaFade ?? 0.45) * ((n - 1 - i) / Math.max(1, n - 1))) : a);
    if (vertical) ctx.fillRect(p, bx.y, t, bx.h);
    else ctx.fillRect(bx.x, p, bx.w, t);
    p += t + gap;
  });
}

function drawStripes(ctx, L, bx, colors) {
  ctx.save();
  roundRectPath(ctx, bx.x, bx.y, bx.w, bx.h, L.radius ?? 0);
  ctx.clip();
  const cols = L.colors ?? ['$accent', '$bg'];
  const sw = L.width ?? 40;
  const diag = bx.w + bx.h;
  ctx.translate(bx.x + bx.w / 2, bx.y + bx.h / 2);
  ctx.rotate(((L.angle ?? 45) * Math.PI) / 180);
  let k = 0;
  for (let d = -diag; d < diag; d += sw) {
    ctx.fillStyle = color(cols[k % cols.length], colors, L.alpha ?? 1);
    ctx.fillRect(d, -diag, sw + 0.5, diag * 2);
    k++;
  }
  ctx.restore();
}

function drawDots(ctx, L, bx, colors) {
  const gap = L.gap ?? 36;
  const r = L.dot ?? 3;
  ctx.fillStyle = color(L.fill ?? '$fg', colors, L.alpha ?? 0.18);
  for (let y = bx.y + gap / 2; y < bx.y + bx.h; y += gap) {
    for (let x = bx.x + gap / 2; x < bx.x + bx.w; x += gap) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function starPath(ctx, cx, cy, R) {
  const r = R * 0.45;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? r : R;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
  }
  ctx.closePath();
}

function drawStars(ctx, L, bx, state) {
  const raw = L.field ? parseInt(state.values?.[L.field] ?? '5', 10) : (L.count ?? 5);
  const count = Math.max(0, Math.min(5, Number.isFinite(raw) ? raw : 5));
  const R = Math.min(bx.h / 2, bx.w / 10.5);
  const gap = R * 0.35;
  const total = 5 * R * 2 + 4 * gap;
  let x = (L.align === 'center' ? bx.x + (bx.w - total) / 2 : bx.x) + R;
  for (let i = 0; i < 5; i++) {
    starPath(ctx, x, bx.y + bx.h / 2, R);
    ctx.fillStyle = color(i < count ? (L.fill ?? '$accent') : '$line', state.colors);
    ctx.fill();
    x += R * 2 + gap;
  }
}

function drawStamps(ctx, L, bx, state) {
  const total = L.total ?? 10;
  const cols = L.cols ?? 5;
  const rows = Math.ceil(total / cols);
  const cell = Math.min(bx.w / cols, bx.h / rows);
  const r = cell * 0.38;
  const ox = bx.x + (bx.w - cell * cols) / 2;
  const oy = bx.y + (bx.h - cell * rows) / 2;
  for (let i = 0; i < total; i++) {
    const cx = ox + (i % cols) * cell + cell / 2;
    const cy = oy + Math.floor(i / cols) * cell + cell / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    if (i === total - 1) {
      ctx.fillStyle = color('$accent', state.colors);
      ctx.fill();
      const label = state.values?.[L.giftField] ?? '';
      if (label) {
        ctx.font = fontString({ font: 'display', weight: 700 }, r * 0.42, state);
        ctx.fillStyle = color('$ink', state.colors);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ellipsize(ctx, label.toLocaleUpperCase('fr'), r * 1.7, 0), cx, cy);
      }
    } else {
      ctx.strokeStyle = color('$fg', state.colors, 0.55);
      ctx.lineWidth = Math.max(3, r * 0.08);
      ctx.setLineDash([r * 0.18, r * 0.14]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}

/* ------------------------------------------------------------------ main */

function visible(L, format, state) {
  if (L.only && !L.only.includes(format)) return false;
  if (L.if && !String(state.values?.[L.if] ?? '').trim()) return false;
  if (L.ifNot && String(state.values?.[L.ifNot] ?? '').trim()) return false;
  if (L.ifImage && !state.images?.[L.ifImage]) return false;
  if (L.ifNoImage && state.images?.[L.ifNoImage]) return false;
  return true;
}

/**
 * Render `template` with `state` into a 2D context sized to the format.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} template validated template JSON
 * @param {{format:string, lang?:string, values:object, colors:object, fonts:object, images?:object, crop?:object}} state
 * @param {{showSafe?:boolean, placeholderLabel?:string, watermark?:string}} [opts]
 * @returns {{overflow:string[], missingImages:string[]}}
 */
export function renderTemplate(ctx, template, state, opts = {}) {
  const fmt = FORMATS[state.format] ?? FORMATS.portrait;
  const W = fmt.w;
  const H = fmt.h;
  const report = { overflow: new Set(), missingImages: new Set() };
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = color('$bg', state.colors);
  ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingQuality = 'high';

  for (const raw of template.layers) {
    const L = layerFor(raw, state.format);
    if (!visible(L, state.format, state)) continue;
    const bx = resolveBox(L.box, W, H);
    ctx.save();
    ctx.globalAlpha = L.alpha != null && L.type !== 'fade' && L.type !== 'dots' && L.type !== 'stripes' ? L.alpha : 1;
    if (L.rot) {
      ctx.translate(bx.x + bx.w / 2, bx.y + bx.h / 2);
      ctx.rotate((L.rot * Math.PI) / 180);
      ctx.translate(-(bx.x + bx.w / 2), -(bx.y + bx.h / 2));
    }
    switch (L.type) {
      case 'rect':
      case 'ellipse': {
        ctx.fillStyle = fillStyleFor(ctx, L, bx, state.colors);
        shapePath(ctx, L.type === 'ellipse' ? 'circle' : L.shape, bx, L.radius);
        if (L.fill || L.gradient) ctx.fill();
        if (L.stroke) {
          ctx.strokeStyle = color(L.stroke, state.colors, L.strokeAlpha ?? 1);
          ctx.lineWidth = L.sw ?? 4;
          if (L.dash) ctx.setLineDash(L.dash);
          ctx.stroke();
        }
        break;
      }
      case 'line': {
        ctx.strokeStyle = color(L.stroke ?? '$fg', state.colors, L.strokeAlpha ?? 1);
        ctx.lineWidth = L.sw ?? 3;
        if (L.dash) ctx.setLineDash(L.dash);
        ctx.beginPath();
        if (L.dir === 'v') {
          ctx.moveTo(bx.x, bx.y);
          ctx.lineTo(bx.x, bx.y + bx.h);
        } else {
          ctx.moveTo(bx.x, bx.y);
          ctx.lineTo(bx.x + bx.w, bx.y);
        }
        ctx.stroke();
        break;
      }
      case 'text':
        drawTextLayer(ctx, L, bx, state, report);
        break;
      case 'list':
        drawList(ctx, L, bx, state, report);
        break;
      case 'image':
        drawImageLayer(ctx, L, bx, state, report, opts);
        break;
      case 'fade':
        drawFade(ctx, L, bx, state.colors);
        break;
      case 'stripes':
        drawStripes(ctx, L, bx, state.colors);
        break;
      case 'dots':
        drawDots(ctx, L, bx, state.colors);
        break;
      case 'stars':
        drawStars(ctx, L, bx, state);
        break;
      case 'stamps':
        drawStamps(ctx, L, bx, state);
        break;
      default:
        break;
    }
    ctx.restore();
  }

  if (opts.watermark) drawWatermark(ctx, W, H, opts.watermark);
  if (opts.showSafe) drawSafeZones(ctx, state.format, W, H);
  ctx.restore();
  return { overflow: [...report.overflow], missingImages: [...report.missingImages] };
}

function drawWatermark(ctx, W, H, text) {
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-Math.PI / 7);
  ctx.font = `700 44px ${FONT_STACKS['Space Grotesk']}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(245,244,238,0.20)';
  ctx.strokeStyle = 'rgba(16,17,16,0.20)';
  ctx.lineWidth = 2;
  for (let y = -H; y < H; y += 190) {
    for (let x = -W; x < W; x += 560) {
      const off = (y / 190) % 2 ? 280 : 0;
      ctx.strokeText(text, x + off, y);
      ctx.fillText(text, x + off, y);
    }
  }
  ctx.restore();
}

function drawSafeZones(ctx, format, W, H) {
  const z = SAFE_ZONES[format];
  if (!z || (!z.top && !z.bottom)) return;
  ctx.save();
  for (const [y, h] of [
    [0, z.top],
    [H - z.bottom, z.bottom],
  ]) {
    ctx.fillStyle = 'rgba(255,107,61,0.12)';
    ctx.fillRect(0, y, W, h);
    ctx.strokeStyle = 'rgba(255,107,61,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let d = -h; d < W; d += 40) {
      ctx.moveTo(d, y + h);
      ctx.lineTo(d + h, y);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y, W, h);
    ctx.clip();
    ctx.beginPath();
    for (let d = -h; d < W; d += 40) {
      ctx.moveTo(d, y + h);
      ctx.lineTo(d + h, y);
    }
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/** Families a template needs (for font preloading before render/export). */
export function fontsNeeded(template, state) {
  const out = new Set(['Space Grotesk']);
  for (const raw of template.layers) {
    for (const fmt of Object.keys(FORMATS)) {
      const L = layerFor(raw, fmt);
      if (L.type === 'text' || L.type === 'list') out.add(resolveFamily(L.font, state));
      if (L.numFont) out.add(resolveFamily(L.numFont, state));
      if (L.valueFont) out.add(resolveFamily(L.valueFont, state));
    }
  }
  out.add(resolveFamily('display', state));
  return [...out].filter((f) => FONT_STACKS[f]);
}

/** Wait until the fonts used by the template are loaded (browser only). */
export async function ensureFonts(template, state) {
  if (typeof document === 'undefined' || !document.fonts) return;
  const fams = fontsNeeded(template, state);
  await Promise.all(
    fams.flatMap((f) => [400, 500, 700, 800].map((w) => document.fonts.load(`${w} 48px "${f}"`, 'AÉé€').catch(() => null))),
  );
}

/** Build the initial editor state for a template. */
export function initialState(template, lang = 'fr', format = 'portrait') {
  const defaults = template.defaults?.[lang] ?? template.defaults?.fr ?? {};
  return {
    format,
    lang,
    values: { ...defaults },
    colors: { ...template.colors },
    fonts: { ...template.fonts },
    images: {},
    crop: {},
  };
}
