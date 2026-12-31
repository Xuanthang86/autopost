// Client-side Canvas image enhancement pipeline (pure math helper is safe to import in Node tests)

const MAX_OUTPUT_DIM = 2048;
const MIN_TARGET_LONG_SIDE = 1200;
const MAX_UPSCALE_FACTOR = 2;

/**
 * Computes optimal resize, exposure, contrast, saturation, and sharpening plan for an image.
 */
export function computeImageEnhancePlan({
  width = 0,
  height = 0,
  type = 'image/jpeg',
  avgLuma = 128,
  contrastSpread = 90,
} = {}) {
  const w = Math.max(0, Number(width) || 0);
  const h = Math.max(0, Number(height) || 0);
  const mime = String(type || '').toLowerCase();

  if (mime === 'image/gif' || !w || !h) {
    return {
      skip: true,
      targetWidth: w,
      targetHeight: h,
      brightness: 1,
      contrast: 1,
      saturation: 1,
      sharpen: 0,
      resized: false,
      notes: [],
    };
  }

  const longSide = Math.max(w, h);
  let scale = 1;
  const notes = [];

  if (longSide > MAX_OUTPUT_DIM) {
    scale = MAX_OUTPUT_DIM / longSide;
    notes.push(`Chuẩn hóa ${MAX_OUTPUT_DIM}px`);
  } else if (longSide < MIN_TARGET_LONG_SIDE) {
    scale = Math.min(MAX_UPSCALE_FACTOR, MIN_TARGET_LONG_SIDE / longSide);
    if (scale > 1.05) {
      notes.push(`Nâng nét ${Math.round(longSide * scale)}px`);
    } else {
      scale = 1;
    }
  }

  const targetWidth = Math.max(1, Math.round(w * scale));
  const targetHeight = Math.max(1, Math.round(h * scale));

  // Gentle adaptive lighting suitable for flower & gift photography
  const luma = Number.isFinite(Number(avgLuma)) ? Number(avgLuma) : 128;
  const spread = Number.isFinite(Number(contrastSpread)) ? Number(contrastSpread) : 90;

  let brightness = 1.0;
  if (luma < 105) {
    brightness = Math.min(1.18, 1 + (115 - luma) / 360);
    notes.push('Cân sáng');
  } else if (luma > 185) {
    brightness = Math.max(0.92, 1 - (luma - 175) / 420);
    notes.push('Dịu sáng');
  }

  let contrast = 1.06;
  if (spread < 75) {
    contrast = 1.14;
    notes.push('Tăng tương phản');
  } else if (spread > 135) {
    contrast = 1.02;
  }

  const saturation = 1.1; // Subtle natural vibrance for petals & fresh produce
  const sharpen = scale > 1.05 ? 0.34 : 0.24;
  notes.push('Tăng độ nét');

  return {
    skip: false,
    targetWidth,
    targetHeight,
    brightness: Number(brightness.toFixed(3)),
    contrast: Number(contrast.toFixed(3)),
    saturation,
    sharpen,
    resized: targetWidth !== w || targetHeight !== h,
    notes,
  };
}

function analyzeLuminance(imageData) {
  const data = imageData.data;
  const step = Math.max(4, Math.floor(data.length / 4 / 6000) * 4);
  let sum = 0;
  let sumSq = 0;
  let count = 0;

  for (let i = 0; i < data.length; i += step) {
    const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    sum += lum;
    sumSq += lum * lum;
    count++;
  }
  if (!count) return { avgLuma: 128, contrastSpread: 90 };
  const avg = sum / count;
  const variance = Math.max(0, sumSq / count - avg * avg);
  // Rough span ~ 2.6 * stdDev
  const spread = Math.sqrt(variance) * 2.6;
  return { avgLuma: avg, contrastSpread: spread };
}

function hasAlphaTransparency(imageData) {
  const data = imageData.data;
  const step = Math.max(4, Math.floor(data.length / 4 / 4000) * 4);
  for (let i = 3; i < data.length; i += step) {
    if (data[i] < 250) return true;
  }
  return false;
}

function applyUnsharpConvolution(ctx, w, h, amount = 0.25) {
  if (!amount || amount <= 0 || w * h > 4_500_000) return;
  const src = ctx.getImageData(0, 0, w, h);
  const dst = ctx.createImageData(w, h);
  const s = src.data;
  const d = dst.data;

  // Mild 3x3 sharpening kernel blended with original
  const k = amount;
  for (let y = 0; y < h; y++) {
    const rowOff = y * w * 4;
    for (let x = 0; x < w; x++) {
      const i = rowOff + x * 4;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        d[i] = s[i];
        d[i + 1] = s[i + 1];
        d[i + 2] = s[i + 2];
        d[i + 3] = s[i + 3];
        continue;
      }
      const up = i - w * 4;
      const down = i + w * 4;
      const left = i - 4;
      const right = i + 4;
      for (let c = 0; c < 3; c++) {
        const val = s[i + c] * (1 + 4 * k) - k * (s[up + c] + s[down + c] + s[left + c] + s[right + c]);
        d[i + c] = val < 0 ? 0 : val > 255 ? 255 : val;
      }
      d[i + 3] = s[i + 3];
    }
  }
  ctx.putImageData(dst, 0, 0);
}

/**
 * Enhances an image File in-browser using HTML5 Canvas.
 * Returns { file, blob, width, height, size, type, enhanced, qualityNote, originalWidth, originalHeight, originalSize }.
 */
export async function enhanceImageFile(file) {
  const fallback = {
    file,
    blob: file,
    width: 0,
    height: 0,
    size: file?.size || 0,
    type: file?.type || 'image/jpeg',
    enhanced: false,
    qualityNote: '',
    originalWidth: 0,
    originalHeight: 0,
    originalSize: file?.size || 0,
  };

  if (
    !file ||
    typeof document === 'undefined' ||
    String(file.type || '').toLowerCase() === 'image/gif'
  ) {
    return fallback;
  }

  let bitmap = null;
  let imgEl = null;
  let objUrl = '';
  let origW = 0;
  let origH = 0;

  try {
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
      origW = bitmap.width;
      origH = bitmap.height;
    } else {
      objUrl = URL.createObjectURL(file);
      imgEl = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = objUrl;
      });
      origW = imgEl.naturalWidth;
      origH = imgEl.naturalHeight;
    }

    if (!origW || !origH) return fallback;

    // Step 1: Analyze luminance & alpha on a compact sample canvas
    const sampleScale = Math.min(1, 240 / Math.max(origW, origH));
    const sw = Math.max(1, Math.round(origW * sampleScale));
    const sh = Math.max(1, Math.round(origH * sampleScale));
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = sw;
    sampleCanvas.height = sh;
    const sCtx = sampleCanvas.getContext('2d');
    if (!sCtx) return { ...fallback, width: origW, height: origH, originalWidth: origW, originalHeight: origH };
    sCtx.drawImage(bitmap || imgEl, 0, 0, sw, sh);
    const sampleData = sCtx.getImageData(0, 0, sw, sh);
    const { avgLuma, contrastSpread } = analyzeLuminance(sampleData);
    const hasAlpha = hasAlphaTransparency(sampleData);

    const plan = computeImageEnhancePlan({
      width: origW,
      height: origH,
      type: file.type,
      avgLuma,
      contrastSpread,
    });
    if (plan.skip) {
      return { ...fallback, width: origW, height: origH, originalWidth: origW, originalHeight: origH };
    }

    // Step 2: Render resized & color-balanced image
    const outCanvas = document.createElement('canvas');
    outCanvas.width = plan.targetWidth;
    outCanvas.height = plan.targetHeight;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return { ...fallback, width: origW, height: origH, originalWidth: origW, originalHeight: origH };

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (typeof ctx.filter === 'string') {
      ctx.filter = `brightness(${plan.brightness}) contrast(${plan.contrast}) saturate(${plan.saturation})`;
    }
    ctx.drawImage(bitmap || imgEl, 0, 0, plan.targetWidth, plan.targetHeight);
    ctx.filter = 'none';

    // Step 3: Subtle unsharp mask for crisp flower details
    applyUnsharpConvolution(ctx, plan.targetWidth, plan.targetHeight, plan.sharpen);

    // Step 4: Choose crisp output format (keep PNG if alpha transparency exists, else JPEG 0.92 or WebP)
    const inputMime = String(file.type || '').toLowerCase();
    const outType = hasAlpha ? 'image/png' : inputMime === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const quality = outType === 'image/png' ? undefined : 0.92;

    const blob = await new Promise((resolve) => outCanvas.toBlob(resolve, outType, quality));
    if (!blob) {
      return { ...fallback, width: origW, height: origH, originalWidth: origW, originalHeight: origH };
    }

    const baseName = (file.name || 'image').replace(/\.[^.]+$/, '');
    const ext = outType === 'image/png' ? 'png' : outType === 'image/webp' ? 'webp' : 'jpg';
    const outName = file.name && file.type === outType ? file.name : `${baseName}.${ext}`;
    const enhancedFile = new File([blob], outName, { type: outType, lastModified: file.lastModified || Date.now() });

    return {
      file: enhancedFile,
      blob: enhancedFile,
      width: plan.targetWidth,
      height: plan.targetHeight,
      size: blob.size,
      type: outType,
      enhanced: true,
      qualityNote: plan.notes.join(' · ') || 'Đã tối ưu',
      originalWidth: origW,
      originalHeight: origH,
      originalSize: file.size || 0,
    };
  } catch {
    return { ...fallback, width: origW, height: origH, originalWidth: origW, originalHeight: origH };
  } finally {
    if (bitmap && typeof bitmap.close === 'function') bitmap.close();
    if (objUrl) URL.revokeObjectURL(objUrl);
  }
}
