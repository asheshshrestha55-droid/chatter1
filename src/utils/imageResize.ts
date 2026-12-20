import { Capacitor } from '@capacitor/core';

const API_ORIGIN = 'https://chatter-133o.onrender.com';

export function resolveMediaUrl(url: string): string {
  if (Capacitor.isNativePlatform() && url.startsWith('/api/')) {
    return `${API_ORIGIN}${url}`;
  }
  return url;
}

export async function fileToUploadDataUrl(
  file: File,
  maxDimension = 1600
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a PNG, JPEG, WEBP, or GIF image.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Image file must be smaller than 15 MB.');
  }

  // Keep animated GIFs intact. Every other image, including small JPEGs,
  // is decoded and re-encoded so Android WebView always sends a canonical
  // PNG/JPEG data URL that the upload API accepts.
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  if (file.type.toLowerCase() === 'image/gif') {
    return rawDataUrl;
  }

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const { width, height } = img;
      if (!width || !height) {
        reject(new Error('This photo could not be decoded. Please try another JPG or PNG.'));
        return;
      }
      const scale = Math.min(1, maxDimension / Math.max(width, height));
      const targetW = Math.max(1, Math.round(width * scale));
      const targetH = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Your browser could not prepare this image. Please try a JPG or PNG photo.'));
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      // Use one canonical MIME for JPEG and all other non-PNG formats.
      const outputMime = file.type.toLowerCase() === 'image/png' ? 'image/png' : 'image/jpeg';
      const convertedDataUrl = canvas.toDataURL(outputMime, 0.86);
      if (!/^data:image\/(png|jpeg);base64,/.test(convertedDataUrl)) {
        reject(new Error('Your browser could not convert this image. Please try a JPG or PNG photo.'));
        return;
      }
      resolve(convertedDataUrl);
    };
    img.onerror = () => reject(new Error('This image format cannot be opened by your browser. Please convert it to JPG or PNG and try again.'));
    img.src = rawDataUrl;
  });
}

export async function uploadImageFile(
  file: File,
  maxDimension = 1600,
  authToken: string
): Promise<string> {
  const dataUrl = await fileToUploadDataUrl(file, maxDimension);
  // Capacitor's Android WebView is served from https://localhost, so a
  // relative API URL would incorrectly target the device instead of Render.
  const uploadEndpoint = Capacitor.isNativePlatform()
    ? `${API_ORIGIN}/api/uploads`
    : '/api/uploads';
  const response = await fetch(uploadEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({ dataUrl, filename: file.name }),
  });
  const payload = (await response.json()) as { url?: string; error?: string };
  if (!response.ok || !payload.url) {
    throw new Error(payload.error ?? 'Failed to upload image.');
  }
  return resolveMediaUrl(payload.url);
}

export async function preparePhoto(file: File): Promise<string> {
  if (file.size > 32 * 1024 * 1024) throw new Error('Choose a photo under 32 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const size = Math.min(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.min(512, size);
    const ctx = canvas.getContext('2d');
    if (!ctx || !size) throw new Error();
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, (image.naturalWidth-size)/2, (image.naturalHeight-size)/2,
      size, size, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch {
    throw new Error('Cannot open this photo. Try a JPG or PNG.');
  } finally { URL.revokeObjectURL(url); }
}
