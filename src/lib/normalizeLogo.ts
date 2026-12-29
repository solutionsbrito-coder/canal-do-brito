/**
 * Normaliza uma logo de canal para caber consistentemente no ChannelBadge:
 * - Recorta bordas totalmente transparentes (trim por alpha).
 * - Centraliza em canvas quadrado com padding.
 * - Reescala para tamanho fixo (default 256x256), preservando proporção.
 * - Devolve PNG transparente.
 *
 * SVG também é rasterizado para PNG (Lote D, item 10). Antes o SVG subia
 * direto para o bucket público, sem sanitização: um SVG pode carregar
 * <script>, links externos e entidades. Rasterizando, a sanitização é
 * por construção — o SVG é desenhado como imagem (contexto inerte: script
 * de SVG carregado via <img> não executa e recurso externo não carrega)
 * e só os pixels viram o arquivo gravado.
 */
export interface NormalizeLogoOptions {
  size?: number;       // canvas final em px (quadrado)
  padding?: number;    // padding (0-1) relativo ao canvas
  alphaThreshold?: number; // 0-255: pixels com alpha menor são considerados vazios
}

/** Maior dimensão ao rasterizar o SVG antes do trim/reescala final. */
const SVG_RASTER_MAX = 1024;

export async function normalizeLogoFile(
  file: File,
  opts: NormalizeLogoOptions = {}
): Promise<File> {
  const size = opts.size ?? 256;
  const padding = opts.padding ?? 0.08;
  const alphaThreshold = opts.alphaThreshold ?? 8;

  const source = await loadSource(file);
  try {
    const { sx, sy, sw, sh } = trimBounds(source, alphaThreshold);

    // Caso a imagem seja sólida sem alpha (JPEG-like rasterizado para PNG),
    // sw/sh podem cobrir tudo — ainda assim re-encaixamos no canvas.
    const innerSize = Math.round(size * (1 - padding * 2));
    const scale = Math.min(innerSize / sw, innerSize / sh);
    const drawW = Math.max(1, Math.round(sw * scale));
    const drawH = Math.max(1, Math.round(sh * scale));
    const dx = Math.round((size - drawW) / 2);
    const dy = Math.round((size - drawH) / 2);

    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas não suportado");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(source.image, sx, sy, sw, sh, dx, dy, drawW, drawH);

    const blob: Blob = await new Promise((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Falha ao gerar PNG"))),
        "image/png"
      )
    );
    const baseName = file.name.replace(/\.[^.]+$/, "") || "logo";
    return new File([blob], `${baseName}.png`, { type: "image/png" });
  } finally {
    source.close?.();
  }
}

/**
 * Prepara o texto do SVG para rasterização determinística.
 *
 * Sem width/height explícitos, o tamanho natural de um SVG via <img>
 * varia por navegador (300×150, 0×0…) e a logo sai cortada ou borrada.
 * Aqui fixamos width/height a partir do viewBox (ou das dimensões
 * declaradas), escalando o maior lado para `targetMax`, e garantimos o
 * xmlns. É só ajuste de atributos da tag raiz via regex — o conteúdo
 * nunca é inserido no DOM da página.
 */
export function prepareSvgForRaster(svgText: string, targetMax: number = SVG_RASTER_MAX): string {
  const openTag = svgText.match(/<svg\b[^>]*>/i);
  if (!openTag) throw new Error("Arquivo SVG inválido (sem tag <svg>)");
  let tag = openTag[0];

  const attr = (name: string): string | null => {
    // (?<![\w-]) evita casar "stroke-width" ao procurar "width".
    const m = tag.match(new RegExp(`(?<![\\w-])${name}\\s*=\\s*["']([^"']*)["']`, "i"));
    return m ? m[1] : null;
  };
  const numeric = (value: string | null): number | null => {
    if (!value) return null;
    const m = value.trim().match(/^([\d.]+)(px)?$/i);
    if (!m) return null; // %, em, etc.: não é dimensão absoluta confiável
    const n = parseFloat(m[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  let width = numeric(attr("width"));
  let height = numeric(attr("height"));
  const viewBox = attr("viewBox")?.trim().split(/[\s,]+/).map(Number);
  if (viewBox && viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0) {
    // viewBox manda na proporção; dimensões declaradas podem estar em
    // outra unidade/escala.
    width = viewBox[2];
    height = viewBox[3];
  }
  if (!width || !height) {
    // Sem viewBox nem dimensões: rasteriza quadrado. O desenho pode sair
    // cortado — limite conhecido, melhor que subir o SVG cru.
    width = width ?? targetMax;
    height = height ?? targetMax;
  }
  const scale = targetMax / Math.max(width, height);
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));

  const setAttr = (name: string, value: string) => {
    const re = new RegExp(`(?<![\\w-])${name}\\s*=\\s*["'][^"']*["']`, "i");
    tag = re.test(tag)
      ? tag.replace(re, `${name}="${value}"`)
      : tag.replace(/<svg\b/i, `<svg ${name}="${value}"`);
  };
  setAttr("width", String(outW));
  setAttr("height", String(outH));
  if (!attr("xmlns")) setAttr("xmlns", "http://www.w3.org/2000/svg");

  return svgText.slice(0, openTag.index) + tag + svgText.slice(openTag.index! + openTag[0].length);
}

/** Blob.text() com fallback para FileReader (navegadores antigos/jsdom). */
async function readFileText(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Falha ao ler o arquivo SVG"));
    reader.readAsText(file);
  });
}

type LoadedSource = {
  image: CanvasImageSource;
  width: number;
  height: number;
  close?: () => void;
};

async function loadSource(file: File): Promise<LoadedSource> {
  if (file.type === "image/svg+xml") {
    const prepared = prepareSvgForRaster(await readFileText(file));
    const blob = new Blob([prepared], { type: "image/svg+xml" });
    const img = await loadImage(blob);
    return {
      image: img.image,
      width: img.width,
      height: img.height,
      close: img.close,
    };
  }
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        image: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      /* fallback abaixo */
    }
  }
  return loadImage(file);
}

async function loadImage(blob: Blob): Promise<LoadedSource> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Falha ao decodificar imagem"));
      el.src = url;
    });
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) throw new Error("Imagem sem dimensões legíveis");
    // Mantém a URL viva até o desenho terminar (close revoga).
    return { image: img, width, height, close: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

function trimBounds(source: LoadedSource, alphaThreshold: number) {
  const w = source.width;
  const h = source.height;
  const tmp = document.createElement("canvas");
  tmp.width = w;
  tmp.height = h;
  const tctx = tmp.getContext("2d");
  if (!tctx) return { sx: 0, sy: 0, sw: w, sh: h };
  tctx.drawImage(source.image, 0, 0);
  let data: Uint8ClampedArray;
  try {
    data = tctx.getImageData(0, 0, w, h).data;
  } catch {
    // Tainted (raríssimo aqui, mas seguro)
    return { sx: 0, sy: 0, sw: w, sh: h };
  }

  let top = h, bottom = -1, left = w, right = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = data[(y * w + x) * 4 + 3];
      if (a > alphaThreshold) {
        if (y < top) top = y;
        if (y > bottom) bottom = y;
        if (x < left) left = x;
        if (x > right) right = x;
      }
    }
  }

  if (bottom < 0 || right < 0) {
    // Imagem totalmente transparente — devolve original
    return { sx: 0, sy: 0, sw: w, sh: h };
  }
  return {
    sx: left,
    sy: top,
    sw: Math.max(1, right - left + 1),
    sh: Math.max(1, bottom - top + 1),
  };
}
