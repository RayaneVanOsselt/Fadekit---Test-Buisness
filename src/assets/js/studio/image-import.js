// Safe local image import: PNG/JPEG/WebP only (checked by MIME AND magic bytes), size & dimension
// limits, EXIF orientation applied, re-encoded through a canvas (drops metadata), never uploaded.
// SVG is refused on purpose (it can carry scripts / external references).

export const ACCEPT = ['image/png', 'image/jpeg', 'image/webp'];
export const MAX_BYTES = 15 * 1024 * 1024;
export const MAX_DIM = 8000;
export const TARGET_MAX = 2160;

export class ImportError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

/** Detect PNG / JPEG / WebP from the first bytes. */
export function sniff(bytes) {
  const b = bytes;
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

function loadViaImg(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImportError('read'));
    };
    img.src = url;
  });
}

/**
 * @param {File} file
 * @returns {Promise<{image: HTMLCanvasElement, thumb: string, width:number, height:number}>}
 */
export async function readImageFile(file) {
  if (!file || !ACCEPT.includes(file.type)) throw new ImportError('type');
  if (file.size > MAX_BYTES) throw new ImportError('size');
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const real = sniff(head);
  if (!real || !ACCEPT.includes(real)) throw new ImportError('type');

  let src;
  try {
    src = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    src = await loadViaImg(file);
  }
  const w = src.width || src.naturalWidth;
  const h = src.height || src.naturalHeight;
  if (!w || !h || w > MAX_DIM || h > MAX_DIM) {
    src.close?.();
    throw new ImportError('dims');
  }
  const scale = Math.min(1, TARGET_MAX / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, cw, ch);
  src.close?.();

  const t = document.createElement('canvas');
  const ts = 112 / Math.max(cw, ch);
  t.width = Math.round(cw * ts);
  t.height = Math.round(ch * ts);
  t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height);
  return { image: canvas, thumb: t.toDataURL('image/png'), width: cw, height: ch };
}
