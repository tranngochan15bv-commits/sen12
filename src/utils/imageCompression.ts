export interface CompressedImageResult {
  dataUrl: string;
  mimeType: string;
  sizeBytes: number;
}

const ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const MAX_DIMENSION = 1600;
const INITIAL_JPEG_QUALITY = 0.8;
const MAX_DATA_URL_CHARS = 720_000;
const TARGET_MAX_BYTES = 520 * 1024;

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl.length;
  return Math.floor(((dataUrl.length - commaIdx - 1) * 3) / 4);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Không thể đọc tệp "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không thể giải mã ảnh tải lên.'));
    img.src = src;
  });
}

function renderScaledJpeg(
  img: HTMLImageElement,
  width: number,
  height: number,
  quality: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

export async function compressImageFile(file: File): Promise<CompressedImageResult> {
  if (!ACCEPTED_TYPES.has(file.type)) {
    throw new Error(
      `Tệp "${file.name}" không hợp lệ. Chỉ chấp nhận ảnh PNG, JPG, JPEG hoặc WEBP.`
    );
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error(`Tệp "${file.name}" quá lớn (trên 15 MB). Vui lòng chọn ảnh nhẹ hơn.`);
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  if (!rawDataUrl) {
    throw new Error(`Không thể đọc dữ liệu ảnh "${file.name}".`);
  }

  try {
    const img = await loadImage(rawDataUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;

    if (!width || !height) {
      const bytes = estimateDataUrlBytes(rawDataUrl);
      if (rawDataUrl.length <= MAX_DATA_URL_CHARS && bytes <= TARGET_MAX_BYTES) {
        return { dataUrl: rawDataUrl, mimeType: file.type, sizeBytes: bytes };
      }
      throw new Error(`Không thể tối ưu kích thước ảnh "${file.name}".`);
    }

    const baseScale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
    const rawBytes = estimateDataUrlBytes(rawDataUrl);
    if (baseScale === 1 && rawDataUrl.length <= 350_000 && rawBytes <= 260 * 1024) {
      return {
        dataUrl: rawDataUrl,
        mimeType: file.type,
        sizeBytes: rawBytes,
      };
    }

    const outMime = 'image/jpeg';
    const attempts: Array<{ scaleFactor: number; quality: number }> = [
      { scaleFactor: baseScale, quality: INITIAL_JPEG_QUALITY },
      { scaleFactor: baseScale, quality: 0.66 },
      { scaleFactor: baseScale, quality: 0.5 },
      { scaleFactor: baseScale * 0.75, quality: 0.55 },
      { scaleFactor: baseScale * 0.55, quality: 0.45 },
      { scaleFactor: baseScale * 0.4, quality: 0.4 },
    ];

    for (const attempt of attempts) {
      const compressed = renderScaledJpeg(
        img,
        width * attempt.scaleFactor,
        height * attempt.scaleFactor,
        attempt.quality
      );
      if (!compressed.startsWith('data:image/')) continue;
      const sizeBytes = estimateDataUrlBytes(compressed);
      if (compressed.length <= MAX_DATA_URL_CHARS && sizeBytes <= TARGET_MAX_BYTES) {
        return {
          dataUrl: compressed,
          mimeType: outMime,
          sizeBytes,
        };
      }
    }

    throw new Error(
      `Ảnh "${file.name}" quá nặng ngay cả sau khi nén. Vui lòng chụp lại ảnh gọn hơn.`
    );
  } catch (err) {
    if (err instanceof Error && err.message.includes('nặng')) {
      throw err;
    }
    const sizeBytes = estimateDataUrlBytes(rawDataUrl);
    if (rawDataUrl.length <= MAX_DATA_URL_CHARS && sizeBytes <= TARGET_MAX_BYTES) {
      return {
        dataUrl: rawDataUrl,
        mimeType: file.type,
        sizeBytes,
      };
    }
    throw new Error(
      `Tệp "${file.name}" vượt quá giới hạn lưu trữ ảnh. Vui lòng chọn ảnh nhẹ hơn.`
    );
  }
}
