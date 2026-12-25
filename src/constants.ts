import type { ArtworkType } from "./types";

export const SGDB_API_BASE = "https://www.steamgriddb.com/api/v2";

export const ASSET_TYPE: Record<ArtworkType, number> = {
  grid_p: 0,
  hero: 1,
  logo: 2,
  grid_l: 3,
};

export const TYPE_LABEL: Record<ArtworkType, string> = {
  grid_p: "Capsule",
  grid_l: "Wide",
  hero: "Hero",
  logo: "Logo",
};

export const CROP_SIZE: Record<ArtworkType, { width: number; height: number }> = {
  grid_p: { width: 600, height: 900 },
  grid_l: { width: 920, height: 430 },
  hero: { width: 1920, height: 620 },
  logo: { width: 1000, height: 500 },
};

export const MIN_SOURCE_SIZE: Record<ArtworkType, { width: number; height: number }> = {
  grid_p: { width: 300, height: 450 },
  grid_l: { width: 460, height: 215 },
  hero: { width: 960, height: 310 },
  logo: { width: 500, height: 250 },
};
