import type { PlanImage } from './types';
import { uid } from './project';

const MAX_SIDE = 4000;

function readAsDataURL(file: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('Could not decode image'));
    i.src = src;
  });
}

function baseName(name: string) {
  return name.replace(/\.[^.]+$/, '');
}

function guessKind(name: string): PlanImage['kind'] {
  const n = name.toLowerCase();
  if (/elev/.test(n)) return 'elevation';
  if (/section|sect\b/.test(n)) return 'section';
  return 'plan';
}

async function fromRaster(file: File): Promise<PlanImage> {
  let src = await readAsDataURL(file);
  let img = await loadImg(src);
  // downscale very large images to keep project files manageable
  const longSide = Math.max(img.naturalWidth, img.naturalHeight);
  if (longSide > MAX_SIDE) {
    const k = MAX_SIDE / longSide;
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    src = c.toDataURL('image/png');
    img = await loadImg(src);
  }
  const name = file.name && file.name !== 'image.png' ? baseName(file.name) : 'Pasted image';
  return {
    id: uid(),
    name,
    kind: guessKind(name),
    src,
    width: img.naturalWidth,
    height: img.naturalHeight,
    scale: null,
  };
}

/** Parse "1,3-5" into page numbers within 1..max */
export function parsePageList(s: string, max: number): number[] {
  const out = new Set<number>();
  for (const part of s.split(',')) {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) continue;
    const a = parseInt(m[1]);
    const b = m[2] ? parseInt(m[2]) : a;
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (i >= 1 && i <= max) out.add(i);
  }
  return [...out].sort((x, y) => x - y);
}

async function fromPdf(file: File, choosePages: (count: number) => Promise<number[] | null>): Promise<PlanImage[]> {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    // Inline the worker as a blob URL so the app also works as a single offline HTML file.
    const src = (await import('pdfjs-dist/build/pdf.worker.min.mjs?raw')).default;
    pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  let pages = [1];
  if (doc.numPages > 1) {
    const chosen = await choosePages(doc.numPages);
    if (!chosen || chosen.length === 0) return [];
    pages = chosen;
  }
  const out: PlanImage[] = [];
  for (const n of pages) {
    const page = await doc.getPage(n);
    const v1 = page.getViewport({ scale: 1 });
    const k = MAX_SIDE / Math.max(v1.width, v1.height);
    const viewport = page.getViewport({ scale: k });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, viewport }).promise;
    const name = `${baseName(file.name)}${doc.numPages > 1 ? ` – p${n}` : ''}`;
    out.push({
      id: uid(),
      name,
      kind: guessKind(name),
      src: canvas.toDataURL('image/png'),
      width: canvas.width,
      height: canvas.height,
      scale: null,
    });
  }
  return out;
}

export async function importFiles(
  files: File[],
  choosePages: (count: number, fileName: string) => Promise<number[] | null>,
): Promise<{ images: PlanImage[]; errors: string[] }> {
  const images: PlanImage[] = [];
  const errors: string[] = [];
  for (const f of files) {
    try {
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
        images.push(...(await fromPdf(f, (c) => choosePages(c, f.name))));
      } else if (f.type.startsWith('image/') || /\.(png|jpe?g|gif|bmp|webp)$/i.test(f.name)) {
        images.push(await fromRaster(f));
      } else {
        errors.push(`${f.name}: unsupported file type (use PNG, JPG, or PDF).`);
      }
    } catch (e) {
      errors.push(`${f.name}: ${(e as Error).message}`);
    }
  }
  return { images, errors };
}
