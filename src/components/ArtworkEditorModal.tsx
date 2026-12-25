import { toaster } from "@decky/api";
import { DialogButton, Focusable, ModalRoot } from "@decky/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { FaCheck, FaTrash } from "react-icons/fa";
import { CROP_SIZE } from "../constants";
import { artworkTypeLabel, t } from "../i18n";
import { applyArtwork, clearArtwork, cropToPngBase64 } from "../services/artwork";
import { getSetting, setSetting } from "../services/settings";
import type { AppliedArtworkRecord, ArtworkResult, ArtworkType, CropState } from "../types";
import {
  CroppedArtworkPreview,
  formatDate,
  keepFocusedElementVisible,
  KeyBadge,
  Pill,
  SectionHeader,
  Surface,
  UI_COLORS,
} from "./ui";

const TYPES: ArtworkType[] = ["grid_p", "grid_l", "hero", "logo"];

const ASPECT_RATIO_LABEL: Record<ArtworkType, string> = {
  grid_p: "2:3",
  grid_l: "46:21",
  hero: "3:1",
  logo: "2:1",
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

function historyKey(appId: number, type: ArtworkType) {
  return `history:${appId}:${type}`;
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
  const viewportW = Math.min(520, Math.max(frameW + 44, 260));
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

export type EditorModalProps = {
  appId: number;
  item: ArtworkResult;
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  initialType: ArtworkType;
  appliedTypes?: Set<ArtworkType>;
  onApplied?: (type: ArtworkType, records: AppliedArtworkRecord[]) => void;
  closeModal?: () => void;
};

export function ArtworkEditorModal({
  appId,
  item,
  dataUrl,
  naturalWidth,
  naturalHeight,
  initialType,
  appliedTypes,
  onApplied,
  closeModal,
}: EditorModalProps) {
  const [type, setType] = useState<ArtworkType>(initialType);
  const [crop, setCrop] = useState<CropState>({ zoom: 1, offsetX: 0, offsetY: 0 });
  const [cropActive, setCropActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<AppliedArtworkRecord[]>([]);
  const [localAppliedTypes, setLocalAppliedTypes] = useState<Set<ArtworkType>>(() => new Set(appliedTypes ?? []));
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
  const zoomPercent = Math.round(((crop.zoom - 1) / 1.5) * 100);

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
    return () => {
      cancelled = true;
    };
  }, [appId, type]);

  function resetCrop() {
    setCrop({ zoom: 1, offsetX: 0, offsetY: 0 });
  }

  function nudgePixels(dxPixels: number, dyPixels: number) {
    setCrop((prev) => {
      const coverScale = Math.max(target.width / naturalWidth, target.height / naturalHeight);
      const drawW = naturalWidth * coverScale * prev.zoom;
      const drawH = naturalHeight * coverScale * prev.zoom;
      const maxPanX = Math.max(0, (drawW - target.width) / 2);
      const maxPanY = Math.max(0, (drawH - target.height) / 2);

      let zoomVal = prev.zoom;
      let nextMaxPanX = maxPanX;
      let nextMaxPanY = maxPanY;

      if ((dxPixels !== 0 && nextMaxPanX < 1) || (dyPixels !== 0 && nextMaxPanY < 1)) {
        zoomVal = Math.max(prev.zoom, 1.08);
        const zoomedDrawW = naturalWidth * coverScale * zoomVal;
        const zoomedDrawH = naturalHeight * coverScale * zoomVal;
        nextMaxPanX = Math.max(0, (zoomedDrawW - target.width) / 2);
        nextMaxPanY = Math.max(0, (zoomedDrawH - target.height) / 2);
      }

      const dx = nextMaxPanX > 0 ? dxPixels / nextMaxPanX : 0;
      const dy = nextMaxPanY > 0 ? dyPixels / nextMaxPanY : 0;
      return {
        zoom: zoomVal,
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
      setLocalAppliedTypes((prev) => new Set(prev).add(type));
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
      setLocalAppliedTypes((prev) => {
        const next = new Set(prev);
        next.delete(type);
        return next;
      });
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
    const input = SteamClient?.Input;
    if (!input?.RegisterForControllerInputMessages) return;

    const clearRepeat = (button: number) => {
      const timer = repeatTimersRef.current[button];
      if (timer) window.clearInterval(timer);
      delete repeatTimersRef.current[button];
    };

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
      try {
        registration?.unregister?.();
      } catch {
        // ignore unregister errors
      }
    };
  }, [target.width, target.height, naturalWidth, naturalHeight]);

  function handleGamepadDirection(event: any) {
    if (!activeRef.current) return;
    const button = Number(event?.detail?.button);
    switch (button) {
      case 9: // DIR_UP - reversed movement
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
    try { event.preventDefault?.(); } catch { }
    try { event.stopPropagation?.(); } catch { }
  }

  function chooseType(nextType: ArtworkType) {
    setType(nextType);
    resetCrop();
  }

  return (
    <ModalRoot
      onCancel={() => {
        if (!activeRef.current) closeModal?.();
      }}
    >
      <div
        onFocusCapture={(e) => keepFocusedElementVisible(e.target)}
        style={{
          width: "min(650px, 92vw)",
          maxHeight: "86vh",
          overflowY: "auto",
          overflowX: "hidden",
          padding: "24px 16px 18px",
          boxSizing: "border-box",
        }}
      >
        <Surface style={{ padding: 16, marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.15 }}>{t("artworkEditor")}</div>
              <div style={{ fontSize: 12, opacity: 0.68, marginTop: 4 }}>{t("editorDescription")}</div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <Pill tone="accent">{item.source || t("web")}</Pill>
              <Pill>{naturalWidth}×{naturalHeight}</Pill>
              <Pill>{artworkTypeLabel(type)} · {ASPECT_RATIO_LABEL[type]}</Pill>
            </div>
          </div>
        </Surface>

        {!cropActive && (
          <Surface style={{ marginBottom: 12 }}>
            <SectionHeader title={t("artworkType")} description={t("artworkTypeDescription")} />
            <Focusable style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, width: "100%" }}>
              {TYPES.map((slot) => {
                const selected = type === slot;
                const isApplied = localAppliedTypes.has(slot);
                return (
                  <DialogButton
                    key={slot}
                    style={{
                      width: "100%",
                      minWidth: 0,
                      padding: "8px 12px",
                      fontSize: 13,
                      border: selected ? `1px solid ${UI_COLORS.accentBorder}` : "1px solid transparent",
                      background: selected ? UI_COLORS.accentSoft : undefined,
                      opacity: selected ? 1 : 0.72,
                      scrollMarginTop: 96,
                      scrollMarginBottom: 72,
                    }}
                    onClick={() => chooseType(slot)}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, width: "100%" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: selected ? 700 : 500 }}>
                        {isApplied && <FaCheck style={{ fontSize: 10, color: UI_COLORS.green }} />}
                        {artworkTypeLabel(slot)}
                      </span>
                      <span style={{ fontSize: 11, opacity: 0.65 }}>{ASPECT_RATIO_LABEL[slot]}</span>
                    </div>
                  </DialogButton>
                );
              })}
            </Focusable>
          </Surface>
        )}

        {currentApplied && !cropActive && (
          <Surface style={{ marginBottom: 12, padding: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, overflow: "hidden" }}>
              <CroppedArtworkPreview
                dataUrl={currentApplied.dataUrl}
                type={currentApplied.type}
                crop={currentApplied.crop}
                maxWidth={116}
                maxHeight={68}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>{t("currentlyApplied")}</div>
                <div style={{ fontSize: 11, opacity: 0.68, marginTop: 3 }}>
                  {artworkTypeLabel(type)} · {CROP_SIZE[currentApplied.type].width}×{CROP_SIZE[currentApplied.type].height}
                </div>
                <div style={{ fontSize: 11, opacity: 0.56, marginTop: 2 }}>{formatDate(currentApplied.savedAt)}</div>
              </div>
              <DialogButton
                style={{ width: 44, minWidth: 44, padding: 0, scrollMarginTop: 96, scrollMarginBottom: 72 }}
                onClick={() => void deleteAppliedArtwork()}
                disabled={busy}
              >
                <FaTrash />
              </DialogButton>
            </div>
          </Surface>
        )}

        <Surface>
          <SectionHeader
            title={cropActive ? t("cropModeType", { type: artworkTypeLabel(type) }) : t("crop")}
            description={cropActive ? t("cropActiveDescription") : t("cropReadyDescription")}
            right={
              cropActive ? (
                <Pill tone="success">{t("active")}</Pill>
              ) : (
                <Pill>{t("targetStatus", { width: target.width, height: target.height })}</Pill>
              )
            }
          />

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10, alignItems: "center" }}>
            {cropActive ? (
              <>
                <Pill>{t("dpadMove")}</Pill>
                <Pill>{t("zoomControl")}</Pill>
                <KeyBadge button="A" label={t("applyLower")} />
                <Pill>{t("resetControl")}</Pill>
                <Pill>{t("backControl")}</Pill>
              </>
            ) : (
              <KeyBadge button="A" label={t("editLower")} />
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
              padding: 12,
              borderRadius: 12,
              boxSizing: "border-box",
              background: cropActive ? "rgba(34, 197, 94, 0.10)" : "rgba(255,255,255,0.025)",
              border: cropActive ? `1px solid ${UI_COLORS.greenBorder}` : `1px solid ${UI_COLORS.border}`,
              transition: "background 150ms ease, border-color 150ms ease",
            }}
          >
            <div
              style={{
                position: "relative",
                width: guide.viewportW,
                maxWidth: "100%",
                height: guide.viewportH,
                overflow: "hidden",
                background: "#0c0e12",
                borderRadius: 12,
                border: cropActive ? "2px solid rgba(74, 222, 128, 0.92)" : "2px solid rgba(255,255,255,0.18)",
                boxShadow: cropActive ? "0 0 0 3px rgba(74, 222, 128, 0.14)" : "none",
              }}
            >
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
              {/* Crop frame + 3x3 rule-of-thirds guide when active */}
              <div
                style={{
                  position: "absolute",
                  left: guide.frameLeft,
                  top: guide.frameTop,
                  width: guide.frameW,
                  height: guide.frameH,
                  border: "2px solid rgba(255,255,255,0.95)",
                  boxShadow: "0 0 0 9999px rgba(0,0,0,0.48)",
                  borderRadius: 6,
                  pointerEvents: "none",
                  overflow: "hidden",
                }}
              >
                {cropActive && (
                  <>
                    <div style={{ position: "absolute", left: "33.33%", top: 0, bottom: 0, width: 1, background: "rgba(255,255,255,0.28)" }} />
                    <div style={{ position: "absolute", left: "66.66%", top: 0, bottom: 0, width: 1, background: "rgba(255,255,255,0.28)" }} />
                    <div style={{ position: "absolute", top: "33.33%", left: 0, right: 0, height: 1, background: "rgba(255,255,255,0.28)" }} />
                    <div style={{ position: "absolute", top: "66.66%", left: 0, right: 0, height: 1, background: "rgba(255,255,255,0.28)" }} />
                  </>
                )}
              </div>
            </div>

            {cropActive ? (
              <div style={{ width: "100%", maxWidth: 420, marginTop: 10, display: "grid", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, opacity: 0.78 }}>
                  <span>{t("zoomLabel")} {crop.zoom.toFixed(2)}×</span>
                  <span>X {crop.offsetX.toFixed(2)} · Y {crop.offsetY.toFixed(2)}</span>
                </div>
                <div style={{ height: 4, borderRadius: 999, background: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
                  <div
                    style={{
                      width: `${Math.max(4, zoomPercent)}%`,
                      height: "100%",
                      borderRadius: 999,
                      background: `linear-gradient(90deg, ${UI_COLORS.accent}, ${UI_COLORS.green})`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 11, opacity: 0.64, marginTop: 8, textAlign: "center" }}>
                {t("targetStatus", { width: target.width, height: target.height })}
              </div>
            )}
          </Focusable>
        </Surface>

        {busy && <div style={{ textAlign: "center", fontSize: 12, opacity: 0.78, paddingTop: 10 }}>{t("applying")}</div>}
      </div>
    </ModalRoot>
  );
}
