import {
  ConfirmModal,
  DialogButton,
  Focusable,
  getGamepadNavigationTrees,
  ModalRoot,
  showModal,
  PanelSection,
  PanelSectionRow,
} from "@decky/ui";
import { toaster } from "@decky/api";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CROP_SIZE } from "../constants";
import { artworkTypeLabel, getLanguage, t } from "../i18n";
import {
  applyArtwork,
  clearArtwork,
  cropToPngBase64,
  getImageDimensions,
  imageUrlToDataUrl,
} from "../services/artwork";
import { getLargeSetting, getSetting, setLargeSetting, setSetting } from "../services/settings";
import { searchWebImages, withTimeout } from "../services/webSearch";
import type { AppliedArtworkRecord, ArtworkResult, ArtworkType, CropState } from "../types";
import { APP_VERSION } from "../version";
import { getPhoneInbox, getPhoneStatus, startPhoneCompanion, stopPhoneCompanion, type PhoneInboxItem, type PhoneSession, type PhoneStatus } from "../services/phoneCompanion";
import { FaMobileAlt, FaSearch, FaTrash } from "react-icons/fa";

const MIN_RESULT_IMAGE_SIZE = 151;
const MAX_SAVED_PHONE_ITEMS = 36;

const TYPES: ArtworkType[] = ["grid_p", "grid_l", "hero", "logo"];
const SEARCH_TYPE: ArtworkType = "grid_p";

function getOverview(appId: number): any {
  try {
    return window.appStore?.GetAppOverviewByAppID?.(appId) ?? window.appStore?.GetAppOverviewByGameID?.(appId);
  } catch {
    return null;
  }
}

function historyKey(appId: number, type: ArtworkType) {
  return `history:${appId}:${type}`;
}

function phoneGalleryKey(appId: number) {
  return `phone-gallery:${appId}`;
}

function formatDate(ts: number) {
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function findScrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null;
  while (node) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

function keepFocusedElementVisible(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el?.getBoundingClientRect) return;

  window.requestAnimationFrame(() => {
    try {
      const scrollParent = findScrollParent(el);
      const targetRect = el.getBoundingClientRect();
      const topSafe = 108;
      const bottomSafe = 84;

      if (scrollParent) {
        const parentRect = scrollParent.getBoundingClientRect();
        const safeTop = Math.max(parentRect.top + topSafe, parentRect.top + 24);
        const safeBottom = Math.min(parentRect.bottom - bottomSafe, parentRect.bottom - 24);

        if (targetRect.top < safeTop) {
          scrollParent.scrollBy({ top: targetRect.top - safeTop, behavior: "smooth" });
        } else if (targetRect.bottom > safeBottom) {
          scrollParent.scrollBy({ top: targetRect.bottom - safeBottom, behavior: "smooth" });
        }
      } else {
        const safeTop = topSafe;
        const safeBottom = window.innerHeight - bottomSafe;
        if (targetRect.top < safeTop || targetRect.bottom > safeBottom) {
          el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        }
      }
    } catch {
      // ignore scroll failures
    }
  });
}

function Surface({
  children,
  style = {},
}: {
  children: ReactNode;
  style?: Record<string, any>;
}) {
  return (
    <div
      style={{
        background: "linear-gradient(180deg, rgba(255,255,255,.065), rgba(255,255,255,.035))",
        border: "1px solid rgba(255,255,255,.08)",
        borderRadius: 14,
        padding: 14,
        boxSizing: "border-box",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function SectionHeader({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 17, fontWeight: 700 }}>{title}</div>
      {description && <div style={{ fontSize: 12, opacity: 0.66, marginTop: 2 }}>{description}</div>}
    </div>
  );
}

function Pill({
  children,
  strong = false,
}: {
  children: ReactNode;
  strong?: boolean;
}) {
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        minHeight: 28,
        padding: "4px 10px",
        borderRadius: 999,
        background: strong ? "rgba(76,150,255,.18)" : "rgba(255,255,255,.055)",
        border: `1px solid ${strong ? "rgba(106,176,255,.30)" : "rgba(255,255,255,.08)"}`,
        fontSize: 11,
        lineHeight: 1.2,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </div>
  );
}

async function prepareResults(
  results: ArtworkResult[],
  onProgress?: (done: number, total: number, hidden: number) => void,
): Promise<{ usable: ArtworkResult[]; hidden: number }> {
  const usable: ArtworkResult[] = [];
  let hidden = 0;

  for (let i = 0; i < results.length; i += 1) {
    const item = { ...results[i] };
    try {
      if (item.width > 0 && item.height > 0 && (item.width < MIN_RESULT_IMAGE_SIZE || item.height < MIN_RESULT_IMAGE_SIZE)) {
        hidden += 1;
      } else {
        const dataUrl = await imageUrlToDataUrl(item.url, item.pageUrl || "");
        const size = await getImageDimensions(dataUrl);
        item.width = size.width;
        item.height = size.height;
        item.previewDataUrl = dataUrl;

        if (size.width >= MIN_RESULT_IMAGE_SIZE && size.height >= MIN_RESULT_IMAGE_SIZE) {
          usable.push(item);
        } else {
          hidden += 1;
        }
      }
    } catch {
      hidden += 1;
    }

    onProgress?.(i + 1, results.length, hidden);
  }

  return { usable, hidden };
}

function PreviewImage({ item }: { item: ArtworkResult }) {
  if (!item.previewDataUrl) return null;
  return <img src={item.previewDataUrl} style={{ width: "100%", height: "100%", objectFit: "contain" }} />;
}

function buildGuideGeometry(
  naturalWidth: number,
  naturalHeight: number,
  targetWidth: number,
  targetHeight: number,
  crop: CropState,
) {
  // Keep the editor compact on the Steam Deck (1280x800) and avoid clipping.
  const maxFrameW = 420;
  const maxFrameH = 250;
  const frameScale = Math.min(maxFrameW / targetWidth, maxFrameH / targetHeight);
  const frameW = targetWidth * frameScale;
  const frameH = targetHeight * frameScale;
  const viewportW = Math.min(500, Math.max(frameW + 44, 260));
  const viewportH = Math.min(310, Math.max(frameH + 44, 190));

  const coverScale = Math.max(targetWidth / naturalWidth, targetHeight / naturalHeight);
  const drawScale = coverScale * frameScale * crop.zoom;
  const drawW = naturalWidth * drawScale;
  const drawH = naturalHeight * drawScale;
  const maxPanX = Math.max(0, (drawW - frameW) / 2);
  const maxPanY = Math.max(0, (drawH - frameH) / 2);
  const frameLeft = (viewportW - frameW) / 2;
  const frameTop = (viewportH - frameH) / 2;
  const imageLeft = frameLeft + (frameW - drawW) / 2 + crop.offsetX * maxPanX;
  const imageTop = frameTop + (frameH - drawH) / 2 + crop.offsetY * maxPanY;

  return {
    viewportW,
    viewportH,
    frameW,
    frameH,
    frameLeft,
    frameTop,
    imageLeft,
    imageTop,
    drawW,
    drawH,
    maxPanX,
    maxPanY,
  };
}

function getPreviewBoxSize(type: ArtworkType, maxWidth: number, maxHeight: number) {
  const target = CROP_SIZE[type];
  const scale = Math.min(maxWidth / target.width, maxHeight / target.height);
  return {
    width: Math.max(44, Math.round(target.width * scale)),
    height: Math.max(22, Math.round(target.height * scale)),
  };
}

function CroppedArtworkPreview({
  dataUrl,
  type,
  crop,
  maxWidth = 220,
  maxHeight = 110,
}: {
  dataUrl: string;
  type: ArtworkType;
  crop: CropState;
  maxWidth?: number;
  maxHeight?: number;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const box = useMemo(() => getPreviewBoxSize(type, maxWidth, maxHeight), [type, maxWidth, maxHeight]);

  useEffect(() => {
    let cancelled = false;
    setSrc(null);
    setFailed(false);

    const run = async () => {
      try {
        const rendered = await cropToPngBase64(dataUrl, type, crop);
        if (!cancelled) setSrc(`data:image/png;base64,${rendered}`);
      } catch {
        if (!cancelled) setFailed(true);
      }
    };

    void run();
    return () => { cancelled = true; };
  }, [dataUrl, type, crop.zoom, crop.offsetX, crop.offsetY]);

  return (
    <div
      style={{
        width: box.width,
        height: box.height,
        background: "rgba(0,0,0,.25)",
        borderRadius: 6,
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      {failed && <div style={{ opacity: 0.55, fontSize: 10, textAlign: "center" }}>{t("previewUnavailable")}</div>}
      {!failed && !src && <div style={{ opacity: 0.45, fontSize: 10, textAlign: "center" }}>{t("rendering")}</div>}
      {src && <img src={src} style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
    </div>
  );
}

function isDirectionButton(button: number, direction: "up" | "down" | "left" | "right") {
  const map = {
    up: [4, 9],
    right: [5, 12],
    down: [6, 10],
    left: [7, 11],
  } as const;
  return (map[direction] as readonly number[]).includes(button);
}

function ConfirmDeleteModal({
  title,
  body,
  onConfirm,
  closeModal,
}: {
  title: string;
  body: string;
  onConfirm: () => void;
  closeModal?: () => void;
}) {
  return (
    <ConfirmModal
      closeModal={closeModal}
      strTitle={title}
      strDescription={body}
      strOKButtonText={t("delete")}
      strCancelButtonText={t("cancel")}
      bDestructiveWarning
      onOK={() => onConfirm()}
    />
  );
}

type EditorModalProps = {
  appId: number;
  item: ArtworkResult;
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  initialType: ArtworkType;
  onApplied?: (type: ArtworkType, records: AppliedArtworkRecord[]) => void;
  closeModal?: () => void;
};

const GP = {
  A: 0,
  B: 1,
  Y: 3,
  UP: 4,
  RIGHT: 5,
  DOWN: 6,
  LEFT: 7,
  L2: 28,
  R2: 29,
} as const;

function ArtworkEditorModal({
  appId,
  item,
  dataUrl,
  naturalWidth,
  naturalHeight,
  initialType,
  onApplied,
  closeModal,
}: EditorModalProps) {
  const [type, setType] = useState<ArtworkType>(initialType);
  const [crop, setCrop] = useState<CropState>({ zoom: 1, offsetX: 0, offsetY: 0 });
  const [cropActive, setCropActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<AppliedArtworkRecord[]>([]);
  const activeRef = useRef(false);
  const busyRef = useRef(false);
  const cropFocusableRef = useRef<HTMLDivElement | null>(null);
  const repeatTimersRef = useRef<Record<number, number>>({});
  const target = CROP_SIZE[type];
  const guide = useMemo(
    () => buildGuideGeometry(naturalWidth, naturalHeight, target.width, target.height, crop),
    [naturalWidth, naturalHeight, target.width, target.height, crop],
  );
  const currentApplied = history[0] ?? null;

  useEffect(() => {
    activeRef.current = cropActive;
  }, [cropActive]);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    let cancelled = false;
    getSetting<AppliedArtworkRecord[]>(historyKey(appId, type), []).then((records) => {
      if (!cancelled) setHistory(Array.isArray(records) ? records : []);
    });
    return () => { cancelled = true; };
  }, [appId, type]);

  function resetCrop() {
    setCrop({ zoom: 1, offsetX: 0, offsetY: 0 });
  }

  function nudgePixels(dxPixels: number, dyPixels: number) {
    setCrop((prev) => {
      // Convert an output-pixel movement into the normalized offset used by cropToPngBase64.
      // This makes D-pad movement visually consistent even at small zoom levels.
      const coverScale = Math.max(target.width / naturalWidth, target.height / naturalHeight);
      const drawW = naturalWidth * coverScale * prev.zoom;
      const drawH = naturalHeight * coverScale * prev.zoom;
      const maxPanX = Math.max(0, (drawW - target.width) / 2);
      const maxPanY = Math.max(0, (drawH - target.height) / 2);

      let zoom = prev.zoom;
      let nextMaxPanX = maxPanX;
      let nextMaxPanY = maxPanY;

      // If the image exactly fits the frame, create a small amount of crop room on the
      // first D-pad movement. Otherwise there is mathematically nowhere to pan.
      if ((dxPixels !== 0 && nextMaxPanX < 1) || (dyPixels !== 0 && nextMaxPanY < 1)) {
        zoom = Math.max(prev.zoom, 1.08);
        const zoomedDrawW = naturalWidth * coverScale * zoom;
        const zoomedDrawH = naturalHeight * coverScale * zoom;
        nextMaxPanX = Math.max(0, (zoomedDrawW - target.width) / 2);
        nextMaxPanY = Math.max(0, (zoomedDrawH - target.height) / 2);
      }

      const dx = nextMaxPanX > 0 ? dxPixels / nextMaxPanX : 0;
      const dy = nextMaxPanY > 0 ? dyPixels / nextMaxPanY : 0;
      return {
        zoom,
        offsetX: Math.max(-1, Math.min(1, Number((prev.offsetX + dx).toFixed(3)))),
        offsetY: Math.max(-1, Math.min(1, Number((prev.offsetY + dy).toFixed(3)))),
      };
    });
  }

  function zoom(delta: number) {
    setCrop((prev) => ({ ...prev, zoom: Math.max(1, Math.min(2.5, Number((prev.zoom + delta).toFixed(2)))) }));
  }

  async function applyCurrent() {
    if (busyRef.current) return;
    setBusy(true);
    busyRef.current = true;
    try {
      const b64 = await cropToPngBase64(dataUrl, type, crop);
      await applyArtwork(appId, type, b64);
      const record: AppliedArtworkRecord = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        appId,
        type,
        savedAt: Date.now(),
        item,
        dataUrl,
        crop,
        naturalWidth,
        naturalHeight,
      };
      const next = [record, ...history.filter((x) => x.item.url !== item.url)].slice(0, 8);
      setHistory(next);
      await setSetting(historyKey(appId, type), next);
      onApplied?.(type, next);
      toaster.toast({ title: t("applied"), body: t("artworkUpdated", { type: artworkTypeLabel(type) }) });
    } catch (e) {
      toaster.toast({ title: t("artworkFinder"), body: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
      busyRef.current = false;
    }
  }

  async function deleteAppliedArtwork() {
    if (busyRef.current) return;
    setBusy(true);
    busyRef.current = true;
    try {
      await clearArtwork(appId, type);
      setHistory([]);
      await setSetting(historyKey(appId, type), []);
      onApplied?.(type, []);
      toaster.toast({ title: t("removed"), body: t("artworkRemoved", { type: artworkTypeLabel(type) }) });
    } catch (e) {
      toaster.toast({ title: t("artworkFinder"), body: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
      busyRef.current = false;
    }
  }

  function activateCrop() {
    setCropActive(true);
    activeRef.current = true;
    window.setTimeout(() => cropFocusableRef.current?.focus(), 0);
  }

  function exitCropMode() {
    setCropActive(false);
    activeRef.current = false;
    window.setTimeout(() => cropFocusableRef.current?.focus(), 0);
  }

  function handleCancelAction() {
    if (activeRef.current) {
      exitCropMode();
      return;
    }
    closeModal?.();
  }

  useEffect(() => {
    const input = (SteamClient as any)?.Input;
    if (!input?.RegisterForControllerInputMessages) return;

    const clearRepeat = (button: number) => {
      const timer = repeatTimersRef.current[button];
      if (timer) window.clearInterval(timer);
      delete repeatTimersRef.current[button];
    };

    // Keep only trigger/reset handling here as a fallback. D-pad is intentionally handled by
    // Focusable.onGamepadDirection below so Steam UI navigation cannot swallow it.
    const runAction = (button: number) => {
      if (!activeRef.current) return;
      if (button === GP.L2) zoom(-0.08);
      if (button === GP.R2) zoom(0.08);
      if (button === GP.Y) resetCrop();
    };

    const registration = input.RegisterForControllerInputMessages((_controllerIndex: number, button: number, pressed: boolean) => {
      if (!activeRef.current || (button !== GP.L2 && button !== GP.R2 && button !== GP.Y)) return;
      if (!pressed) {
        clearRepeat(button);
        return;
      }
      runAction(button);
      if (button !== GP.Y && !repeatTimersRef.current[button]) {
        repeatTimersRef.current[button] = window.setInterval(() => runAction(button), 105);
      }
    });

    return () => {
      Object.keys(repeatTimersRef.current).forEach((key) => clearRepeat(Number(key)));
      try { registration?.unregister?.(); } catch { }
    };
  }, [target.width, target.height, naturalWidth, naturalHeight]);

  function handleGamepadDirection(event: any) {
    if (!activeRef.current) return;
    const button = Number(event?.detail?.button);
    switch (button) {
      case 9: // GamepadButton.DIR_UP - reversed movement
        nudgePixels(0, 28);
        break;
      case 10: // DIR_DOWN - reversed movement
        nudgePixels(0, -28);
        break;
      case 11: // DIR_LEFT - reversed movement
        nudgePixels(28, 0);
        break;
      case 12: // DIR_RIGHT - reversed movement
        nudgePixels(-28, 0);
        break;
      default:
        return;
    }
    // Prevent Steam's focus navigator from moving away from the crop surface.
    try { event.preventDefault?.(); } catch { }
    try { event.stopPropagation?.(); } catch { }
  }

  function chooseType(nextType: ArtworkType) {
    setType(nextType);
    resetCrop();
  }

  return (
    <ModalRoot onCancel={() => {
      if (!activeRef.current) closeModal?.();
    }}>
      <div onFocusCapture={(e) => keepFocusedElementVisible(e.target)} style={{ width: "min(640px, 92vw)", maxHeight: "86vh", overflowY: "auto", overflowX: "hidden", padding: "28px 16px 18px", boxSizing: "border-box" }}>
        <Surface style={{ padding: 16, marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1 }}>{t("artworkEditor")}</div>
              <div style={{ fontSize: 12, opacity: 0.68, marginTop: 4 }}>{t("editorDescription")}</div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <Pill strong>{item.source || t("web")}</Pill>
              <Pill>{naturalWidth}×{naturalHeight}</Pill>
              <Pill>{artworkTypeLabel(type)}</Pill>
            </div>
          </div>
        </Surface>

        {!cropActive && (
          <Surface style={{ marginBottom: 12 }}>
            <SectionHeader title={t("artworkType")} description={t("artworkTypeDescription")} />
            <Focusable style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, width: "100%" }}>
              {TYPES.map((t) => (
                <DialogButton key={t} style={{ width: "100%", minWidth: 0, paddingLeft: 8, paddingRight: 8, fontSize: 14, opacity: type === t ? 1 : 0.62, scrollMarginTop: 96, scrollMarginBottom: 72 }} onClick={() => chooseType(t)}>
                  {artworkTypeLabel(t)}
                </DialogButton>
              ))}
            </Focusable>
          </Surface>
        )}

        {currentApplied && !cropActive && (
          <Surface style={{ marginBottom: 12, padding: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, overflow: "hidden" }}>
              <CroppedArtworkPreview dataUrl={currentApplied.dataUrl} type={currentApplied.type} crop={currentApplied.crop} maxWidth={116} maxHeight={68} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>{t("currentlyApplied")}</div>
                <div style={{ fontSize: 11, opacity: 0.66, marginTop: 3 }}>{artworkTypeLabel(type)} · {CROP_SIZE[currentApplied.type].width}×{CROP_SIZE[currentApplied.type].height}</div>
                <div style={{ fontSize: 11, opacity: 0.56, marginTop: 2 }}>{formatDate(currentApplied.savedAt)}</div>
              </div>
              <DialogButton style={{ width: 46, minWidth: 46, padding: 0, scrollMarginTop: 96, scrollMarginBottom: 72 }} onClick={() => void deleteAppliedArtwork()} disabled={busy}>
                <FaTrash />
              </DialogButton>
            </div>
          </Surface>
        )}

        <Surface>
          <SectionHeader
            title={cropActive ? t("cropModeType", { type: artworkTypeLabel(type) }) : t("crop")}
            description={cropActive ? t("cropActiveDescription") : t("cropReadyDescription")}
          />

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
            {cropActive ? (
              <>
                <Pill strong>{t("active")}</Pill>
                <Pill>{t("dpadMove")}</Pill>
                <Pill>{t("zoomControl")}</Pill>
                <Pill>A {t("applyLower")}</Pill>
                <Pill>{t("resetControl")}</Pill>
                <Pill>{t("backControl")}</Pill>
              </>
            ) : (
              <Pill>A {t("editLower")}</Pill>
            )}
          </div>

          <Focusable
            ref={cropFocusableRef}
            onActivate={() => {
              if (cropActive) void applyCurrent();
              else activateCrop();
            }}
            onCancel={() => handleCancelAction()}
            onGamepadDirection={cropActive ? handleGamepadDirection : undefined}
            noFocusRing
            style={{
              width: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              padding: 10,
              borderRadius: 12,
              boxSizing: "border-box",
              background: cropActive ? "rgba(52,140,95,.12)" : "rgba(255,255,255,.025)",
              border: cropActive ? "1px solid rgba(93,230,157,.35)" : "1px solid rgba(255,255,255,.06)",
            }}
          >
            <div style={{ position: "relative", width: guide.viewportW, maxWidth: "100%", height: guide.viewportH, overflow: "hidden", background: "#0f0f10", borderRadius: 12, border: cropActive ? "2px solid rgba(93,230,157,.95)" : "2px solid rgba(255,255,255,.18)", boxShadow: cropActive ? "0 0 0 2px rgba(93,230,157,.14)" : "none" }}>
              <img
                src={dataUrl}
                style={{
                  position: "absolute",
                  left: guide.imageLeft,
                  top: guide.imageTop,
                  width: guide.drawW,
                  height: guide.drawH,
                  objectFit: "fill",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  left: guide.frameLeft,
                  top: guide.frameTop,
                  width: guide.frameW,
                  height: guide.frameH,
                  border: "2px solid rgba(255,255,255,.95)",
                  boxShadow: "0 0 0 9999px rgba(0,0,0,.42)",
                  borderRadius: 8,
                  pointerEvents: "none",
                }}
              />
            </div>
            <div style={{ fontSize: 11, opacity: 0.62, marginTop: 8, textAlign: "center" }}>
              {cropActive ? t("zoomStatus", { zoom: crop.zoom.toFixed(2), x: crop.offsetX.toFixed(2), y: crop.offsetY.toFixed(2) }) : t("targetStatus", { width: target.width, height: target.height })}
            </div>
          </Focusable>
        </Surface>

        {busy && <div style={{ textAlign: "center", fontSize: 12, opacity: 0.72, paddingTop: 10 }}>{t("applying")}</div>}
      </div>
    </ModalRoot>
  );
}

function PhoneCompanionModal({
  session,
  closeModal,
}: {
  session: PhoneSession;
  closeModal?: () => void;
}) {
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=190x190&margin=8&data=${encodeURIComponent(session.url)}`;
  const [status, setStatus] = useState<PhoneStatus>({ connected: false, device: "", received_total: 0 });

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const next = await getPhoneStatus();
        if (!cancelled) setStatus(next);
      } catch { }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, []);

  return (
    <ModalRoot onCancel={() => closeModal?.()}>
      <div style={{ width: "min(580px, 92vw)", padding: "20px 16px 18px", boxSizing: "border-box" }}>
        <Surface>
          <SectionHeader title={t("phoneCompanion")} description={t("phoneCompanionDescription")} />
          <div style={{ display: "grid", gridTemplateColumns: "190px minmax(0, 1fr)", gap: 16, alignItems: "center" }}>
            <div style={{ width: 190, height: 190, borderRadius: 14, overflow: "hidden", background: "white", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <img src={qrUrl} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            </div>
            <div style={{ minWidth: 0, display: "grid", gap: 10 }}>
              <div>
                <div style={{ fontSize: 12, opacity: 0.68 }}>{t("openPhoneAddress")}</div>
                <div style={{ fontSize: 14, fontWeight: 700, marginTop: 4, wordBreak: "break-all" }}>{session.url}</div>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Pill strong>{t("pair", { code: session.pair_code })}</Pill>
                <Pill>{session.ip}:{session.port}</Pill>
                <Pill strong={status.connected}>{status.connected ? t("phoneConnected") : t("phoneWaiting")}</Pill>
              </div>
              {status.connected && (
                <div style={{ fontSize: 12, opacity: 0.82, lineHeight: 1.5 }}>
                  {t("phoneConnectedDetail", { device: status.device || t("phoneDevice"), count: status.received_total })}
                </div>
              )}
              <div style={{ fontSize: 12, opacity: 0.74, lineHeight: 1.5 }}>
                {t("phoneSteps")}
              </div>
            </div>
          </div>
        </Surface>
      </div>
    </ModalRoot>
  );
}


export default function ArtworkPage() {
  const appId = Number(window.location.pathname.split("/").filter(Boolean).pop() ?? 0);
  const overview = useMemo(() => getOverview(appId), [appId]);
  const fallbackName = overview?.display_name ?? overview?.sort_as ?? `App ${appId}`;

  const [query, setQuery] = useState(fallbackName);
  const [type, setType] = useState<ArtworkType>("grid_p");
  const mode = "smart" as const;
  const allowAdult = true;
  const [webItems, setWebItems] = useState<ArtworkResult[]>([]);
  const [phoneItems, setPhoneItems] = useState<ArtworkResult[]>([]);
  const [searched, setSearched] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [visibleCount, setVisibleCount] = useState(12);
  const [phoneSession, setPhoneSession] = useState<PhoneSession | null>(null);
  const [phoneLastId, setPhoneLastId] = useState(0);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const searchRunRef = useRef(0);
  const pendingFocusIndexRef = useRef<number | null>(null);
  const phoneLastIdRef = useRef(0);
  const phoneGalleryLoadedRef = useRef(false);
  const phoneCardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [activeTab, setActiveTab] = useState<"phone" | "web" | "history">("phone");
  const [appliedHistory, setAppliedHistory] = useState<AppliedArtworkRecord[]>([]);

  const hasAnyResults = phoneItems.length > 0 || searched || webItems.length > 0 || appliedHistory.length > 0;

  useEffect(() => {
    let cancelled = false;
    setPhoneItems([]);
    phoneGalleryLoadedRef.current = false;
    getLargeSetting<ArtworkResult[]>(phoneGalleryKey(appId), []).then((saved) => {
      if (cancelled) return;
      const normalized = Array.isArray(saved)
        ? saved
            .filter((item) => item && typeof item === "object" && item.previewDataUrl)
            .slice(0, MAX_SAVED_PHONE_ITEMS)
            .map((item, index) => ({
              ...item,
              id: item.id ?? `saved-phone-${index}`,
              source: item.source || t("phone"),
            }))
        : [];
      setPhoneItems(normalized);
      phoneGalleryLoadedRef.current = true;
    }).catch(() => {
      phoneGalleryLoadedRef.current = true;
    });

    return () => {
      cancelled = true;
    };
  }, [appId]);

  useEffect(() => {
    if (!phoneGalleryLoadedRef.current) return;
    void setLargeSetting(phoneGalleryKey(appId), phoneItems.slice(0, MAX_SAVED_PHONE_ITEMS)).catch(() => {
      // The live phone gallery still works even if browser storage quota is full.
    });
  }, [appId, phoneItems]);

  async function reloadAppliedHistory() {
    const groups = await Promise.all(TYPES.map((t) => getSetting<AppliedArtworkRecord[]>(historyKey(appId, t), [])));
    const combined = groups
      .flat()
      .filter((record) => record && typeof record === "object" && record.dataUrl)
      .sort((a, b) => b.savedAt - a.savedAt);
    setAppliedHistory(combined);
  }

  useEffect(() => {
    void reloadAppliedHistory();
  }, [appId]);

  const fail = (error: unknown) => toaster.toast({
    title: t("artworkFinder"),
    body: error instanceof Error ? error.message : String(error),
  });

  async function doSearch() {
    if (!query.trim()) return;
    const runId = Date.now();
    searchRunRef.current = runId;
    setBusy(true);
    setBusyLabel(t("searchingOnce"));
    setSearched(true);
    setWebItems([]);
    setSearchError("");
    setVisibleCount(12);

    try {
      const baseQuery = query.trim();
      const gameQuery = /\bgame\b/i.test(baseQuery) ? baseQuery : `${baseQuery} game`;
      const [primary, gameExtra] = await withTimeout(
        Promise.all([
          searchWebImages(baseQuery, SEARCH_TYPE, 40, allowAdult, mode),
          searchWebImages(gameQuery, SEARCH_TYPE, 40, allowAdult, mode),
        ]),
        20000,
        t("search"),
      );
      if (searchRunRef.current !== runId) return;

      const seen = new Set<string>();
      const pool = [...(primary.results ?? []), ...(gameExtra.results ?? [])]
        .filter((item) => {
          const key = (item.url || "").split("?")[0].toLowerCase();
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .slice(0, 64);

      setBusyLabel(pool.length ? t("loadingImageProgress", { done: 0, total: pool.length, hidden: 0 }) : t("loadingImageInfo"));
      const filtered = await prepareResults(pool, (done, total, hidden) => {
        if (searchRunRef.current !== runId) return;
        setBusyLabel(t("loadingImageProgress", { done, total, hidden }));
      });
      if (searchRunRef.current !== runId) return;
      setWebItems(filtered.usable);
      setActiveTab("web");
      window.setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
    } catch (e) {
      if (searchRunRef.current !== runId) return;
      setSearchError(e instanceof Error ? e.message : String(e));
      fail(e);
    } finally {
      if (searchRunRef.current === runId) {
        setBusy(false);
        setBusyLabel("");
      }
    }
  }

  async function chooseArtwork(item: ArtworkResult) {
    setBusy(true);
    setBusyLabel(t("openingEditor"));
    try {
      const nextDataUrl = item.previewDataUrl || await imageUrlToDataUrl(item.url, item.pageUrl || "");
      const nextSize = await getImageDimensions(nextDataUrl);
      const initialType = type;
      const Content = ({ closeModal }: { closeModal?: () => void }) => (
        <ArtworkEditorModal
          appId={appId}
          item={{ ...item, width: nextSize.width, height: nextSize.height }}
          dataUrl={nextDataUrl}
          naturalWidth={nextSize.width}
          naturalHeight={nextSize.height}
          initialType={initialType}
          closeModal={closeModal}
          onApplied={(appliedType) => {
            setType(appliedType);
            void reloadAppliedHistory();
          }}
        />
      );
      showModal(<Content />);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }


  async function reapplyHistoryRecord(record: AppliedArtworkRecord) {
    if (busy) return;
    setBusy(true);
    setBusyLabel(t("applyingType", { type: artworkTypeLabel(record.type) }));
    try {
      const b64 = await cropToPngBase64(record.dataUrl, record.type, record.crop);
      await applyArtwork(appId, record.type, b64);
      setType(record.type);
      toaster.toast({ title: t("applied"), body: t("artworkReapplied", { type: artworkTypeLabel(record.type) }) });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  async function deleteHistoryRecord(record: AppliedArtworkRecord) {
    const existing = await getSetting<AppliedArtworkRecord[]>(historyKey(appId, record.type), []);
    await setSetting(historyKey(appId, record.type), existing.filter((x) => x.id !== record.id));
    await reloadAppliedHistory();
  }

  async function clearAppliedType(targetType: ArtworkType) {
    if (busy) return;
    setBusy(true);
    setBusyLabel(t("removingType", { type: artworkTypeLabel(targetType) }));
    try {
      await clearArtwork(appId, targetType);
      await setSetting(historyKey(appId, targetType), []);
      await reloadAppliedHistory();
      toaster.toast({ title: t("removed"), body: t("artworkRemoved", { type: artworkTypeLabel(targetType) }) });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  type NativeFocusNode = {
    Element?: Element;
    m_rgChildren?: NativeFocusNode[];
    BTakeFocus?: () => boolean;
  };

  function takeNativeFocus(target: HTMLElement | null | undefined) {
    if (!target) return false;
    try {
      const trees = (getGamepadNavigationTrees?.() || []) as Array<{ Root?: NativeFocusNode }>;
      for (const tree of trees) {
        const pending = tree.Root ? [tree.Root] : [];
        while (pending.length) {
          const node = pending.pop();
          if (!node) continue;
          if (node.Element === target && typeof node.BTakeFocus === "function") {
            node.BTakeFocus();
            return true;
          }
          if (Array.isArray(node.m_rgChildren)) pending.push(...node.m_rgChildren);
        }
      }
    } catch { }
    return false;
  }

  function focusPhoneTarget(target: HTMLElement | null | undefined, event?: any) {
    if (!target) return;
    try { event?.preventDefault?.(); } catch { }
    try { event?.stopPropagation?.(); } catch { }
    if (!takeNativeFocus(target)) {
      try { target.focus(); } catch { }
    }
    keepFocusedElementVisible(target);
  }

  function focusArtworkTab(tab: "phone" | "web" | "history", event?: any, source?: HTMLElement | null) {
    const doc = source?.ownerDocument ?? phoneCardRefs.current.find(Boolean)?.ownerDocument ?? document;
    const host = doc.querySelector(`[data-artwork-tab="${tab}"]`) as HTMLElement | null;
    const target = (host?.querySelector('button, [tabindex]:not([tabindex="-1"])') as HTMLElement | null) ?? host;
    focusPhoneTarget(target, event);
  }

  function handlePhoneGridDirection(index: number, event: any) {
    const button = Number(event?.detail?.button);
    const columns = 2;

    let next = index;
    if (isDirectionButton(button, "up")) {
      if (index < columns) {
        // Native Steam focus must be handed back to the tab itself. DOM .focus() alone
        // does not reliably move the gamepad navigation cursor in QAM.
        focusArtworkTab("phone", event, phoneCardRefs.current[index]);
        return;
      }
      next = index - columns;
    }
    else if (isDirectionButton(button, "down")) next = index + columns;
    else if (isDirectionButton(button, "left")) next = index % columns === 0 ? index : index - 1;
    else if (isDirectionButton(button, "right")) next = index % columns === columns - 1 ? index : index + 1;
    else return;

    if (next < 0 || next >= phoneItems.length || next === index) return;
    focusPhoneTarget(phoneCardRefs.current[next], event);
  }

  async function phoneEntryToArtwork(entry: PhoneInboxItem): Promise<ArtworkResult | null> {
    try {
      const dataUrl = entry.kind === "data_url"
        ? String(entry.data_url || "")
        : await imageUrlToDataUrl(String(entry.url || ""), "");
      if (!dataUrl) return null;

      const size = await getImageDimensions(dataUrl);
      if (size.width < MIN_RESULT_IMAGE_SIZE || size.height < MIN_RESULT_IMAGE_SIZE) {
        return null;
      }

      return {
        id: `phone-${entry.id}`,
        url: entry.kind === "url" ? String(entry.url || "") : `phone-upload:${entry.id}`,
        width: size.width,
        height: size.height,
        source: t("phone"),
        title: entry.name || t("phoneImage"),
        previewDataUrl: dataUrl,
      };
    } catch {
      return null;
    }
  }

  async function addPhoneItems(entries: PhoneInboxItem[]) {
    const accepted: ArtworkResult[] = [];
    let skipped = 0;

    for (const entry of entries) {
      const item = await phoneEntryToArtwork(entry);
      if (item) accepted.push(item);
      else skipped += 1;
    }

    if (accepted.length > 0) {
      setPhoneItems((prev) => {
        const incomingIds = new Set(accepted.map((item) => String(item.id)));
        const remaining = prev.filter((item) => !incomingIds.has(String(item.id)));
        return [...accepted.reverse(), ...remaining].slice(0, MAX_SAVED_PHONE_ITEMS);
      });
      setSearched(true);
      setActiveTab("phone");
      toaster.toast({
        title: t("receivedFromPhone"),
        body: t("phoneAdded", {
          accepted: accepted.length,
          plural: accepted.length === 1 ? "" : "s",
          skipped: skipped ? t("skippedSuffix", { count: skipped }) : "",
        }),
      });
      window.setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
    } else if (skipped > 0) {
      toaster.toast({
        title: t("phoneImagesSkipped"),
        body: t("phoneSkippedBody", {
          count: skipped,
          plural: skipped === 1 ? "" : "s",
          size: MIN_RESULT_IMAGE_SIZE,
        }),
      });
    }
  }

  function removePhoneItem(id: string | number) {
    const Content = ({ closeModal }: { closeModal?: () => void }) => (
      <ConfirmDeleteModal
        title={t("deletePhoneImageTitle")}
        body={t("deletePhoneImageBody")}
        onConfirm={() => setPhoneItems((prev) => prev.filter((item) => String(item.id) !== String(id)))}
        closeModal={closeModal}
      />
    );
    showModal(<Content />);
  }

  function clearPhoneItems() {
    const Content = ({ closeModal }: { closeModal?: () => void }) => (
      <ConfirmDeleteModal
        title={t("clearPhoneImagesTitle")}
        body={t("clearPhoneImagesBody")}
        onConfirm={() => {
          setPhoneItems([]);
          toaster.toast({ title: t("phoneImagesCleared"), body: t("phoneImagesClearedBody") });
        }}
        closeModal={closeModal}
      />
    );
    showModal(<Content />);
  }

  async function openPhoneCompanion() {
    try {
      const session = phoneSession ?? await startPhoneCompanion(query.trim(), getLanguage());
      if (!phoneSession) {
        phoneLastIdRef.current = 0;
        setPhoneLastId(0);
        setPhoneSession(session);
      }
      const Content = ({ closeModal }: { closeModal?: () => void }) => (
        <PhoneCompanionModal session={session} closeModal={closeModal} />
      );
      showModal(<Content />);
    } catch (e) {
      fail(e);
    }
  }

  useEffect(() => {
    phoneLastIdRef.current = phoneLastId;
  }, [phoneLastId]);

  useEffect(() => {
    if (!phoneSession) return;
    let cancelled = false;
    let running = false;

    const poll = async () => {
      if (running || cancelled) return;
      running = true;
      try {
        const drained: PhoneInboxItem[] = [];
        let cursor = phoneLastIdRef.current;

        // Drain one image per RPC call. This is slower on paper but much more reliable for
        // large phone photos because the Decky bridge never has to serialize several base64
        // image payloads in a single response.
        for (let i = 0; i < 12 && !cancelled; i += 1) {
          const incoming = await getPhoneInbox(cursor);
          if (!incoming.length) break;
          const entry = incoming[0];
          drained.push(entry);
          cursor = Math.max(cursor, entry.id);
        }

        if (!cancelled && drained.length > 0) {
          await addPhoneItems(drained);
          if (!cancelled) {
            phoneLastIdRef.current = cursor;
            setPhoneLastId(cursor);
          }
        }
      } catch {
        // Keep polling; phone companion may briefly restart.
      } finally {
        running = false;
      }
    };

    void poll();
    const timer = window.setInterval(() => void poll(), 1100);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [phoneSession]);

  useEffect(() => {
    return () => {
      void stopPhoneCompanion().catch(() => undefined);
    };
  }, []);

  function showMoreResults() {
    const firstNewIndex = visibleCount;
    pendingFocusIndexRef.current = firstNewIndex;
    setVisibleCount((n) => Math.min(n + 12, webItems.length));
  }

  useEffect(() => {
    const index = pendingFocusIndexRef.current;
    if (index == null || index >= visibleCount) return;

    pendingFocusIndexRef.current = null;
    const timer = window.setTimeout(() => {
      const host = document.querySelector(`[data-artwork-result-index="${index}"]`) as HTMLElement | null;
      const focusTarget = (host?.querySelector('button, [tabindex]:not([tabindex="-1"])') as HTMLElement | null) ?? host;
      try { focusTarget?.focus(); } catch { }
      if (focusTarget) keepFocusedElementVisible(focusTarget);
    }, 120);

    return () => window.clearTimeout(timer);
  }, [visibleCount, webItems.length]);

  const renderGrid = (
    list: ArtworkResult[],
    kind: "phone" | "web",
    limit = list.length,
  ) => (
    <PanelSectionRow>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12, width: "100%" }}>
        {list.slice(0, limit).map((item, index) => (
          <div key={String(item.id)} {...(kind === "web" ? { "data-artwork-result-index": index } : {})} style={{ minWidth: 0 }}>
            {kind === "phone" ? (
              <Surface style={{ padding: 8, position: "relative" }}>
                <Focusable
                  ref={(el) => { phoneCardRefs.current[index] = el; }}
                  onActivate={() => void chooseArtwork(item)}
                  onSecondaryButton={(event) => {
                    try { event?.preventDefault?.(); } catch { }
                    try { event?.stopPropagation?.(); } catch { }
                    removePhoneItem(item.id);
                  }}
                  onOKActionDescription={t("editLower")}
                  onSecondaryActionDescription={t("deleteLower")}
                  onGamepadDirection={(event) => handlePhoneGridDirection(index, event)}
                  style={{
                    width: "100%",
                    height: 232,
                    padding: 8,
                    boxSizing: "border-box",
                    borderRadius: 10,
                    background: "rgba(0,0,0,.16)",
                    scrollMarginTop: 110,
                    scrollMarginBottom: 84,
                  }}
                >
                  <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ minHeight: 0, flex: 1, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,.24)", borderRadius: 8, overflow: "hidden" }}>
                      <PreviewImage item={item} />
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 11, opacity: 0.75 }}>
                      <span>{t("phone")}</span>
                      {item.width > 0 && item.height > 0 && <span>{item.width}×{item.height}</span>}
                    </div>
                    <div style={{ fontSize: 12, opacity: 0.92, textAlign: "center", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      A {t("editLower")} · X {t("deleteLower")}
                    </div>
                  </div>
                </Focusable>
              </Surface>
            ) : (
              <Surface style={{ padding: 8 }}>
                <DialogButton style={{ width: "100%", padding: 8, height: 248, overflow: "hidden", scrollMarginTop: 110, scrollMarginBottom: 84 }} onClick={() => chooseArtwork(item)}>
                  <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ minHeight: 0, flex: 1, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,.24)", borderRadius: 8, overflow: "hidden" }}>
                      <PreviewImage item={item} />
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 11, opacity: 0.75 }}>
                      <span>{item.source || t("web")}</span>
                      {item.width > 0 && item.height > 0 && <span>{item.width}×{item.height}</span>}
                    </div>
                    <div style={{ fontSize: 12, opacity: 0.92, textAlign: "center" }}>{t("chooseTypeCrop")}</div>
                  </div>
                </DialogButton>
              </Surface>
            )}
          </div>
        ))}
      </div>
    </PanelSectionRow>
  );

  return (
    <div onFocusCapture={(e) => keepFocusedElementVisible(e.target)} style={{ height: "100vh", overflowY: "auto", boxSizing: "border-box", padding: "58px 18px 104px", maxWidth: 980, margin: "0 auto", WebkitOverflowScrolling: "touch" }}>
      <Surface style={{ marginBottom: 16, padding: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.05 }}>{t("artworkFinder")}</div>
            <div style={{ opacity: 0.66, fontSize: 12, marginTop: 4 }}>{fallbackName}</div>
          </div>
          <Pill strong>v{APP_VERSION}</Pill>
        </div>
      </Surface>

      <PanelSection>
        <Surface style={{ marginBottom: 16 }}>
          <SectionHeader title={t("search")} description={t("phoneCompanionDescription")} />
          <PanelSectionRow>
            <div style={{ width: "100%", display: "grid", gap: 8 }}>
              <div
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "0 8px 0 14px",
                  minHeight: 52,
                  borderRadius: 12,
                  background: "rgba(0,0,0,.16)",
                  border: "1px solid rgba(255,255,255,.08)",
                  boxSizing: "border-box",
                }}
              >
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !busy && query.trim()) void doSearch(); }}
                  placeholder={t("gameNamePlaceholder")}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    width: "100%",
                    background: "transparent",
                    border: "none",
                    outline: "none",
                    color: "white",
                    fontSize: 15,
                    lineHeight: 1.3,
                  }}
                />
                <Focusable
                  style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    flexShrink: 0,
                  }}
                >
                  <DialogButton
                    style={{ width: 44, minWidth: 44, height: 40, padding: 0, flexShrink: 0, scrollMarginTop: 116, scrollMarginBottom: 84 }}
                    disabled={busy || !query.trim()}
                    onClick={doSearch}
                  >
                    <FaSearch />
                  </DialogButton>
                  <DialogButton
                    style={{ width: 44, minWidth: 44, height: 40, padding: 0, flexShrink: 0, scrollMarginTop: 116, scrollMarginBottom: 84 }}
                    onClick={() => void openPhoneCompanion()}
                  >
                    <FaMobileAlt />
                  </DialogButton>
                </Focusable>
              </div>

              {(busy || searchError || phoneSession) && (
                <div style={{ fontSize: 12, opacity: 0.74, paddingLeft: 2 }}>
                  {busy ? (busyLabel || t("working")) : searchError ? searchError : t("phoneReady", { ip: phoneSession?.ip || "", port: phoneSession?.port || "" })}
                </div>
              )}
            </div>
          </PanelSectionRow>
        </Surface>
      </PanelSection>

      {hasAnyResults && (
        <div ref={resultsRef} style={{ scrollMarginTop: 116 }}>
          <PanelSection>
            <Surface>
              <SectionHeader
                title={t("artworkLibrary")}
                description={t("artworkLibraryDescription")}
              />

              <Focusable style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, width: "100%", marginBottom: 14 }}>
                <div data-artwork-tab="phone"><DialogButton style={{ width: "100%", opacity: activeTab === "phone" ? 1 : 0.58 }} onClick={() => setActiveTab("phone")}>
                  {t("phone")} · {phoneItems.length}
                </DialogButton></div>
                <div data-artwork-tab="web"><DialogButton style={{ width: "100%", opacity: activeTab === "web" ? 1 : 0.58 }} onClick={() => setActiveTab("web")}>
                  {t("web")} · {webItems.length}
                </DialogButton></div>
                <div data-artwork-tab="history"><DialogButton style={{ width: "100%", opacity: activeTab === "history" ? 1 : 0.58 }} onClick={() => setActiveTab("history")}>
                  {t("history")} · {appliedHistory.length}
                </DialogButton></div>
              </Focusable>

              {activeTab === "phone" && (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 10 }}>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 700 }}>{t("fromPhone")}</div>
                      <div style={{ fontSize: 12, opacity: 0.7, marginTop: 3 }}>{t("fromPhoneDescription")}</div>
                    </div>
                    {phoneItems.length > 0 && (
                      <DialogButton
                        style={{ width: 46, minWidth: 46, height: 40, padding: 0 }}
                        onClick={clearPhoneItems}
                      >
                        <FaTrash />
                        <span style={{ position: "absolute", width: 1, height: 1, padding: 0, margin: -1, overflow: "hidden", clip: "rect(0, 0, 0, 0)", whiteSpace: "nowrap", border: 0 }}>
                          {t("clearAll")}
                        </span>
                      </DialogButton>
                    )}
                  </div>
                  {phoneItems.length > 0 ? renderGrid(phoneItems, "phone") : (
                    <Surface style={{ padding: 14, background: "rgba(255,255,255,.03)" }}>
                      <div style={{ fontSize: 13, opacity: 0.76 }}>{t("noPhoneImages")}</div>
                    </Surface>
                  )}
                </>
              )}

              {activeTab === "web" && (
                <>
                  <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>{t("webResults")}</div>
                  <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 12 }}>{t("webResultsDescription")}</div>
                  {webItems.length > 0 ? renderGrid(webItems, "web", visibleCount) : (
                    <Surface style={{ padding: 14, background: "rgba(255,255,255,.03)" }}>
                      <div style={{ fontSize: 13, opacity: 0.76 }}>{searched ? t("noUsableWebImages") : t("searchToLoad")}</div>
                    </Surface>
                  )}
                  {visibleCount < webItems.length && (
                    <PanelSectionRow>
                      <DialogButton style={{ width: "100%", scrollMarginTop: 110, scrollMarginBottom: 84 }} onClick={showMoreResults}>
                        {t("showMore")}
                      </DialogButton>
                    </PanelSectionRow>
                  )}
                </>
              )}

              {activeTab === "history" && (
                <>
                  <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>{t("appliedByType")}</div>
                  <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 12 }}>{t("appliedByTypeDescription")}</div>
                  <Focusable style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10, width: "100%", marginBottom: 16 }}>
                    {TYPES.map((targetType) => {
                      const current = appliedHistory.find((record) => record.type === targetType) ?? null;
                      return (
                        <Surface key={targetType} style={{ padding: 10 }}>
                          <div style={{ display: "grid", gap: 8 }}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                              <div style={{ fontSize: 13, fontWeight: 700 }}>{artworkTypeLabel(targetType)}</div>
                              <div style={{ fontSize: 10, opacity: 0.6 }}>{CROP_SIZE[targetType].width}×{CROP_SIZE[targetType].height}</div>
                            </div>
                            {current ? (
                              <CroppedArtworkPreview dataUrl={current.dataUrl} type={current.type} crop={current.crop} maxWidth={210} maxHeight={92} />
                            ) : (
                              <div style={{ height: 70, borderRadius: 8, background: "rgba(0,0,0,.18)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, opacity: 0.55 }}>
                                {t("noSavedPreview")}
                              </div>
                            )}
                            <DialogButton style={{ width: "100%" }} onClick={() => void clearAppliedType(targetType)} disabled={busy}>
                              Clear applied {artworkTypeLabel(targetType)}
                            </DialogButton>
                          </div>
                        </Surface>
                      );
                    })}
                  </Focusable>

                  <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>{t("appliedHistory")}</div>
                  <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 12 }}>{t("appliedHistoryDescription")}</div>
                  {appliedHistory.length === 0 ? (
                    <Surface style={{ padding: 14, background: "rgba(255,255,255,.03)" }}>
                      <div style={{ fontSize: 13, opacity: 0.76 }}>{t("noAppliedHistory")}</div>
                    </Surface>
                  ) : (
                    <Focusable style={{ display: "grid", gap: 10, width: "100%" }}>
                      {appliedHistory.map((record) => (
                        <Surface key={record.id} style={{ padding: 10 }}>
                          <div style={{ display: "grid", gridTemplateColumns: "104px minmax(0, 1fr) auto", gap: 10, alignItems: "center" }}>
                            <CroppedArtworkPreview dataUrl={record.dataUrl} type={record.type} crop={record.crop} maxWidth={104} maxHeight={64} />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 700 }}>{artworkTypeLabel(record.type)}</div>
                              <div style={{ fontSize: 11, opacity: 0.68, marginTop: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{record.item.title || record.item.source || t("savedArtwork")}</div>
                              <div style={{ fontSize: 11, opacity: 0.56, marginTop: 2 }}>{formatDate(record.savedAt)}</div>
                            </div>
                            <div style={{ display: "flex", gap: 6 }}>
                              <DialogButton style={{ width: 76, minWidth: 76 }} onClick={() => void reapplyHistoryRecord(record)} disabled={busy}>{t("apply")}</DialogButton>
                              <DialogButton style={{ width: 44, minWidth: 44, padding: 0 }} onClick={() => void deleteHistoryRecord(record)}><FaTrash /></DialogButton>
                            </div>
                          </div>
                        </Surface>
                      ))}
                    </Focusable>
                  )}
                </>
              )}
            </Surface>
          </PanelSection>
        </div>
      )}
    </div>
  );
}
