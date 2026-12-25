export type ArtworkType = "grid_p" | "grid_l" | "hero" | "logo";
export type SearchMode = "smart" | "general" | "adult" | "steam" | "dlsite" | "ryuugames" | "brave" | "google";

export interface ArtworkResult {
  id: string | number;
  url: string;
  thumb?: string;
  width: number;
  height: number;
  source?: string;
  title?: string;
  pageUrl?: string;
  score?: number;
  note?: string;
  mime?: string;
  style?: string;
  previewDataUrl?: string;
}


export interface CropState {
  zoom: number;
  offsetX: number;
  offsetY: number;
}

export interface AppliedArtworkRecord {
  id: string;
  appId: number;
  type: ArtworkType;
  savedAt: number;
  item: ArtworkResult;
  dataUrl: string;
  crop: CropState;
  naturalWidth: number;
  naturalHeight: number;
}
