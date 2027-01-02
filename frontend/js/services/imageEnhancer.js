// Client-side Canvas image enhancement & Facebook Fanpage format normalization pipeline
// (pure math helper is safe to import in Node tests)

import {
  inferImageMime,
  getImageFormatLabel,
  needsFanpageConversion,
  getFanpageOutputFormat,
} from '../utils.js';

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

async function decodeImageSource(file, inputMime) {
  // SVG renders cleanly through HTMLImageElement; ensure fallback size if missing explicit dimensions
  const isSvg = inputMime === 'image/svg+xml';
  if (!isSvg && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() =>
        createImageBitmap(file)
      );
      return { source: bitmap, width: bitmap.width, height: bitmap.height, cleanup: () => bitmap.close?.() };
    } catch {
      // Fall through to HTMLImageElement decoder
    }
  }

  const objUrl = URL.createObjectURL(file);
  try {
    const imgEl = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('DECODE_FAILED'));
      img.src = objUrl;
    });
    const w = imgEl.naturalWidth || (isSvg ? 1200 : 0);
    const h = imgEl.naturalHeight || (isSvg ? 1200 : 0);
    if (!w || !h) {
      URL.revokeObjectURL(objUrl);
      throw new Error('DECODE_FAILED');
    }
    return { source: imgEl, width: w, height: h, cleanup: () => URL.revokeObjectURL(objUrl) };
  } catch (err) {
    URL.revokeObjectURL(objUrl);
    throw err;
  }
}

/**
 * Enhances and/or normalizes an image File in-browser into a Facebook Fanpage–safe format
 * (JPEG .jpg, PNG .png if alpha transparency exists, or GIF .gif untouched).
 * Always converts non-Fanpage formats (.webp, .avif, .bmp, .jfif, .tiff, .heic, .heif, .svg)
 * even when `enhance` is false.
 */
export async function enhanceImageFile(file, { enhance = true } = {}) {
  const inputMime = inferImageMime(file);
  const inputLabel = getImageFormatLabel(inputMime, file?.name || '');
  const mustConvert = needsFanpageConversion(inputMime, file?.name || '');

  const fallback = {
    file,
    blob: file,
    width: 0,
    height: 0,
    size: file?.size || 0,
    type: inputMime || file?.type || 'image/jpeg',
    enhanced: false,
    converted: false,
    convertedFrom: '',
    qualityNote: '',
    originalWidth: 0,
    originalHeight: 0,
    originalSize: file?.size || 0,
    failedDecode: false,
    error: '',
  };

  if (!file || typeof document === 'undefined') {
    return fallback;
  }

  // Animated GIFs are already accepted directly by Facebook Graph API
  if (inputMime === 'image/gif') {
    try {
      const decoded = await decodeImageSource(file, inputMime);
      const dims = { width: decoded.width, height: decoded.height };
      decoded.cleanup();
      return {
        ...fallback,
        type: 'image/gif',
        width: dims.width,
        height: dims.height,
        originalWidth: dims.width,
        originalHeight: dims.height,
        qualityNote: 'Giữ nguyên GIF gốc (hỗ trợ Fanpage)',
      };
    } catch {
      return fallback;
    }
  }

  let decoded = null;
  try {
    decoded = await decodeImageSource(file, inputMime);
    const { source, width: origW, height: origH } = decoded;

    // Step 1: Analyze luminance & alpha on a compact sample canvas
    const sampleScale = Math.min(1, 240 / Math.max(origW, origH));
    const sw = Math.max(1, Math.round(origW * sampleScale));
    const sh = Math.max(1, Math.round(origH * sampleScale));
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = sw;
    sampleCanvas.height = sh;
    const sCtx = sampleCanvas.getContext('2d');
    if (!sCtx) {
      return { ...fallback, width: origW, height: origH, originalWidth: origW, originalHeight: origH };
    }
    sCtx.drawImage(source, 0, 0, sw, sh);
    const sampleData = sCtx.getImageData(0, 0, sw, sh);
    const { avgLuma, contrastSpread } = analyzeLuminance(sampleData);
    const hasAlpha = hasAlphaTransparency(sampleData);

    // If auto-enhance is OFF and format is already Fanpage-safe, keep original bytes untouched
    if (!enhance && !mustConvert) {
      return {
        ...fallback,
        width: origW,
        height: origH,
        originalWidth: origW,
        originalHeight: origH,
      };
    }

    const plan = enhance
      ? computeImageEnhancePlan({
          width: origW,
          height: origH,
          type: inputMime,
          avgLuma,
          contrastSpread,
        })
      : {
          skip: false,
          targetWidth: Math.max(1, Math.round(origW * Math.min(1, MAX_OUTPUT_DIM / Math.max(origW, origH)))),
          targetHeight: Math.max(1, Math.round(origH * Math.min(1, MAX_OUTPUT_DIM / Math.max(origW, origH)))),
          brightness: 1,
          contrast: 1,
          saturation: 1,
          sharpen: 0,
          resized: Math.max(origW, origH) > MAX_OUTPUT_DIM,
          notes: [],
        };

    // Ensure rasterized SVG has crisp display resolution for Facebook
    let targetW = plan.targetWidth;
    let targetH = plan.targetHeight;
    if (inputMime === 'image/svg+xml' && Math.max(targetW, targetH) < MIN_TARGET_LONG_SIDE) {
      const s = MIN_TARGET_LONG_SIDE / Math.max(targetW, targetH);
      targetW = Math.round(targetW * s);
      targetH = Math.round(targetH * s);
    }

    // Step 2: Render canvas in sRGB color space (matches Facebook & mobile displays accurately)
    const { type: outType, ext } = getFanpageOutputFormat({ inputMime, hasAlpha });
    const outCanvas = document.createElement('canvas');
    outCanvas.width = targetW;
    outCanvas.height = targetH;
    let ctx = null;
    try {
      ctx = outCanvas.getContext('2d', { colorSpace: 'srgb' });
    } catch {
      ctx = null;
    }
    if (!ctx) ctx = outCanvas.getContext('2d');
    if (!ctx) {
      return { ...fallback, width: origW, height: origH, originalWidth: origW, originalHeight: origH };
    }

    // White backdrop for transparent sources exported to JPEG so alpha never turns black
    if (outType === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (enhance && typeof ctx.filter === 'string') {
      ctx.filter = `brightness(${plan.brightness}) contrast(${plan.contrast}) saturate(${plan.saturation})`;
    }
    ctx.drawImage(source, 0, 0, targetW, targetH);
    ctx.filter = 'none';

    // Step 3: Subtle sharpening only when quality enhancement is enabled
    if (enhance && plan.sharpen > 0) {
      applyUnsharpConvolution(ctx, targetW, targetH, plan.sharpen);
    }

    // Step 4: Export strictly as Fanpage-optimal JPG (0.92 sRGB) for opaque photos, or PNG when transparency exists
    const quality = outType === 'image/png' ? undefined : 0.92;
    const blob = await new Promise((resolve) => outCanvas.toBlob(resolve, outType, quality));
    if (!blob) {
      return { ...fallback, width: origW, height: origH, originalWidth: origW, originalHeight: origH };
    }

    const baseName = (file.name || 'image').replace(/\.[^.]+$/, '') || 'image';
    const outName = `${baseName}.${ext}`;
    const outFile = new File([blob], outName, { type: outType, lastModified: file.lastModified || Date.now() });

    const outLabel = ext === 'png' ? 'PNG' : 'JPG';
    const converted = mustConvert || inputMime !== outType;
    const convertedFrom = converted ? `${inputLabel} → ${outLabel}` : '';
    const noteParts = [];
    if (convertedFrom) noteParts.push(convertedFrom);
    else if (outType === 'image/jpeg') noteParts.push('JPG sRGB');
    if (enhance) noteParts.push(...plan.notes);
    else if (plan.resized) noteParts.push(`Chuẩn hóa ${MAX_OUTPUT_DIM}px`);

    return {
      file: outFile,
      blob: outFile,
      width: targetW,
      height: targetH,
      size: blob.size,
      type: outType,
      enhanced: Boolean(enhance),
      converted,
      convertedFrom,
      qualityNote: noteParts.join(' · ') || 'Chuẩn JPG Fanpage',
      originalWidth: origW,
      originalHeight: origH,
      originalSize: file.size || 0,
      failedDecode: false,
      error: '',
    };
  } catch {
    if (inputMime === 'image/heic' || inputMime === 'image/heif') {
      return {
        ...fallback,
        failedDecode: true,
        error: `Trình duyệt hiện tại chưa đọc được định dạng ${inputLabel}. Vui lòng mở bằng Safari hoặc chuyển sang JPG/PNG trước khi tải lên.`,
      };
    }
    if (mustConvert) {
      return {
        ...fallback,
        failedDecode: true,
        error: `Không thể chuyển đổi định dạng ${inputLabel} sang JPG/PNG để dùng trên Fanpage. Vui lòng lưu lại dưới dạng JPG hoặc PNG.`,
      };
    }
    return {
      ...fallback,
      failedDecode: true,
      error: 'Không đọc được tệp ảnh này. Tệp có thể bị lỗi hoặc sai định dạng.',
    };
  } finally {
    if (decoded) decoded.cleanup();
  }
}
