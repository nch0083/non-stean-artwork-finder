import { fetchNoCors } from "@decky/api";
import { ASSET_TYPE, CROP_SIZE, MIN_SOURCE_SIZE } from "../constants";
import type { ArtworkType, CropState } from "../types";

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Failed to decode image"));
    image.src = dataUrl;
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  return btoa(binary);
}

export async function imageUrlToDataUrl(url: string, referer = ""): Promise<string> {
  const headers: Record<string, string> = { Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8" };
  if (referer) headers.Referer = referer;
  const res = await fetchNoCors(url, { headers });
  if (!res.ok) throw new Error(`Image HTTP ${res.status}`);
  const raw = new Uint8Array(await res.arrayBuffer());
  if (!raw.length) throw new Error("Empty image response");
  if (raw.length > 16 * 1024 * 1024) throw new Error("Image is too large (over 16 MB)");
  const mime = res.headers.get("content-type")?.split(";")[0] ||
    (url.toLowerCase().includes(".jpg") || url.toLowerCase().includes(".jpeg")
      ? "image/jpeg"
      : url.toLowerCase().includes(".webp")
        ? "image/webp"
        : "image/png");
  return `data:${mime};base64,${bytesToBase64(raw)}`;
}

export async function getImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  const image = await loadImage(dataUrl);
  return { width: image.naturalWidth, height: image.naturalHeight };
}

export function isImageTooSmall(type: ArtworkType, width: number, height: number): boolean {
  const min = MIN_SOURCE_SIZE[type];
  return width > 0 && height > 0 && (width < min.width || height < min.height);
}

export function getMinSourceLabel(type: ArtworkType): string {
  const min = MIN_SOURCE_SIZE[type];
  return `${min.width}×${min.height}`;
}

export async function cropToPngBase64(dataUrl: string, type: ArtworkType, crop: CropState): Promise<string> {
  const image = await loadImage(dataUrl);
  const target = CROP_SIZE[type];
  const canvas = document.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");

  const coverScale = Math.max(target.width / image.naturalWidth, target.height / image.naturalHeight);
  const scale = coverScale * crop.zoom;
  const drawW = image.naturalWidth * scale;
  const drawH = image.naturalHeight * scale;
  const maxPanX = Math.max(0, (drawW - target.width) / 2);
  const maxPanY = Math.max(0, (drawH - target.height) / 2);
  const x = (target.width - drawW) / 2 + crop.offsetX * maxPanX;
  const y = (target.height - drawH) / 2 + crop.offsetY * maxPanY;

  ctx.clearRect(0, 0, target.width, target.height);
  ctx.drawImage(image, x, y, drawW, drawH);
  return canvas.toDataURL("image/png").split(",")[1];
}

function getAppsClient() {
  const apps = SteamClient?.Apps;
  if (!apps?.SetCustomArtworkForApp || !apps?.ClearCustomArtworkForApp) {
    throw new Error("SteamClient.Apps artwork API is unavailable in this SteamOS session.");
  }
  return apps;
}

export async function applyArtwork(appId: number, type: ArtworkType, pngBase64: string): Promise<void> {
  const apps = getAppsClient();
  const assetType = ASSET_TYPE[type] as any;
  await apps.ClearCustomArtworkForApp(appId, assetType);
  await new Promise((resolve) => setTimeout(resolve, 450));
  await apps.SetCustomArtworkForApp(appId, pngBase64, "png", assetType);
}

export async function clearArtwork(appId: number, type: ArtworkType): Promise<void> {
  const apps = getAppsClient();
  const assetType = ASSET_TYPE[type] as any;
  await apps.ClearCustomArtworkForApp(appId, assetType);
}
