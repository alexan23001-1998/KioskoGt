export interface OptimizedImageResult {
  dataUrl: string;
  format: 'webp' | 'jpeg';
  originalBytes: number;
  optimizedBytes: number;
  savingsPercent: number;
  width: number;
  height: number;
}

export interface OptimizeImageOptions {
  maxSize?: number;
  maxChars?: number;
  preferWebP?: boolean;
  initialQuality?: number;
}

export const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const estimateDataUrlBytes = (dataUrl: string): number => {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
};

let cachedWebPSupport: boolean | null = null;

const supportsWebPEncoding = (): boolean => {
  if (cachedWebPSupport !== null) return cachedWebPSupport;
  try {
    const test = document.createElement('canvas');
    test.width = 2;
    test.height = 2;
    const out = test.toDataURL('image/webp', 0.5);
    cachedWebPSupport = out.startsWith('data:image/webp');
  } catch {
    cachedWebPSupport = false;
  }
  return cachedWebPSupport;
};

const drawScaled = (
  img: HTMLImageElement,
  targetMax: number,
  opaqueBackground: boolean,
): { canvas: HTMLCanvasElement; width: number; height: number } => {
  const scale = Math.min(1, targetMax / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo procesar la imagen en el navegador.');
  }
  if (opaqueBackground) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);
  return { canvas, width, height };
};

/**
 * Optimizes an image file in the browser using WebP (when supported) with JPEG fallback
 * and multi-pass dimension/quality scaling so it stays compact for cloud storage.
 */
export async function optimizeImageForCloud(
  file: File,
  options: OptimizeImageOptions = {},
): Promise<OptimizedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecciona un archivo de imagen válido (JPG, PNG o WebP).');
  }

  const {
    maxSize = 360,
    maxChars = 58000,
    preferWebP = true,
    initialQuality = 0.78,
  } = options;

  const sourceDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Formato de imagen no compatible.'));
    image.src = sourceDataUrl;
  });

  const useWebP = preferWebP && supportsWebPEncoding();
  const mimeType = useWebP ? 'image/webp' : 'image/jpeg';
  const format: 'webp' | 'jpeg' = useWebP ? 'webp' : 'jpeg';

  let currentMax = maxSize;
  let bestUrl = '';
  let bestWidth = img.width;
  let bestHeight = img.height;

  for (let pass = 0; pass < 4; pass++) {
    const { canvas, width, height } = drawScaled(img, currentMax, !useWebP);
    bestWidth = width;
    bestHeight = height;

    let quality = pass === 0 ? initialQuality : Math.max(0.42, initialQuality - pass * 0.12);
    let candidate = canvas.toDataURL(mimeType, quality);

    while (candidate.length > maxChars && quality > 0.28) {
      quality = Number((quality - 0.12).toFixed(2));
      candidate = canvas.toDataURL(mimeType, quality);
    }

    bestUrl = candidate;
    if (bestUrl.length <= maxChars) break;
    currentMax = Math.max(120, Math.round(currentMax * 0.76));
  }

  // Fallback to JPEG if WebP ended up larger than limit for some browsers/images
  if (useWebP && bestUrl.length > maxChars) {
    const { canvas, width, height } = drawScaled(img, Math.min(maxSize, 260), true);
    let quality = 0.68;
    let candidate = canvas.toDataURL('image/jpeg', quality);
    while (candidate.length > maxChars && quality > 0.26) {
      quality = Number((quality - 0.12).toFixed(2));
      candidate = canvas.toDataURL('image/jpeg', quality);
    }
    if (candidate.length <= maxChars) {
      const optimizedBytes = estimateDataUrlBytes(candidate);
      const originalBytes = Math.max(file.size || optimizedBytes, optimizedBytes);
      const savingsPercent = Math.max(
        0,
        Math.round(((originalBytes - optimizedBytes) / originalBytes) * 100),
      );
      return {
        dataUrl: candidate,
        format: 'jpeg',
        originalBytes,
        optimizedBytes,
        savingsPercent,
        width,
        height,
      };
    }
  }

  if (bestUrl.length > maxChars) {
    throw new Error('La imagen sigue siendo muy pesada. Prueba con otra más pequeña.');
  }

  const optimizedBytes = estimateDataUrlBytes(bestUrl);
  const originalBytes = Math.max(file.size || optimizedBytes, 1);
  const savingsPercent = Math.max(
    0,
    Math.round(((originalBytes - optimizedBytes) / originalBytes) * 100),
  );

  return {
    dataUrl: bestUrl,
    format,
    originalBytes,
    optimizedBytes,
    savingsPercent,
    width: bestWidth,
    height: bestHeight,
  };
}

/**
 * Backwards-compatible helper returning only the optimized data URL string.
 */
export async function compressGalleryImage(
  file: File,
  maxSize = 260,
  maxChars = 58000,
): Promise<string> {
  const result = await optimizeImageForCloud(file, {
    maxSize,
    maxChars,
    preferWebP: true,
    initialQuality: 0.76,
  });
  return result.dataUrl;
}
