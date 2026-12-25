import { ConfirmModal, DialogButton } from "@decky/ui";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { CROP_SIZE } from "../constants";
import { t } from "../i18n";
import { cropToPngBase64 } from "../services/artwork";
import type { ArtworkType, CropState } from "../types";

export const UI_COLORS = {
  accent: "#1a9fff",
  accentSoft: "rgba(26, 159, 255, 0.18)",
  accentBorder: "rgba(96, 184, 255, 0.42)",
  green: "#4ade80",
  greenSoft: "rgba(34, 197, 94, 0.16)",
  greenBorder: "rgba(74, 222, 128, 0.40)",
  dangerSoft: "rgba(239, 68, 68, 0.16)",
  dangerBorder: "rgba(248, 113, 113, 0.38)",
  surfaceBg: "linear-gradient(180deg, rgba(255,255,255,0.075), rgba(255,255,255,0.035))",
  surfaceSubtle: "rgba(255, 255, 255, 0.035)",
  border: "rgba(255, 255, 255, 0.09)",
} as const;

export function formatDate(ts: number): string {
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

export function keepFocusedElementVisible(target: EventTarget | null): void {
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

export function Surface({
  children,
  style = {},
}: {
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        background: UI_COLORS.surfaceBg,
        border: `1px solid ${UI_COLORS.border}`,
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

export function SectionHeader({
  title,
  description,
  right,
}: {
  title: string;
  description?: string;
  right?: ReactNode;
}) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 10 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: "-0.1px" }}>{title}</div>
        {description && <div style={{ fontSize: 12, opacity: 0.68, marginTop: 2, lineHeight: 1.4 }}>{description}</div>}
      </div>
      {right && <div style={{ flexShrink: 0 }}>{right}</div>}
    </div>
  );
}

export function Pill({
  children,
  tone = "default",
  strong = false,
}: {
  children: ReactNode;
  tone?: "default" | "accent" | "success" | "danger";
  strong?: boolean;
}) {
  const effectiveTone = strong && tone === "default" ? "accent" : tone;
  const stylesByTone = {
    default: { bg: "rgba(255,255,255,0.06)", border: "rgba(255,255,255,0.10)", color: "inherit" },
    accent: { bg: UI_COLORS.accentSoft, border: UI_COLORS.accentBorder, color: "#d6ecff" },
    success: { bg: UI_COLORS.greenSoft, border: UI_COLORS.greenBorder, color: "#ccfbe0" },
    danger: { bg: UI_COLORS.dangerSoft, border: UI_COLORS.dangerBorder, color: "#fecaca" },
  }[effectiveTone];

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        minHeight: 26,
        padding: "3px 10px",
        borderRadius: 999,
        background: stylesByTone.bg,
        border: `1px solid ${stylesByTone.border}`,
        color: stylesByTone.color,
        fontSize: 11,
        fontWeight: effectiveTone === "default" ? 500 : 700,
        lineHeight: 1.2,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </div>
  );
}

export function KeyBadge({
  button,
  label,
}: {
  button: string;
  label: string;
}) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, opacity: 0.92 }}>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          minWidth: 18,
          height: 18,
          padding: "0 5px",
          borderRadius: 5,
          background: "rgba(255,255,255,0.14)",
          border: "1px solid rgba(255,255,255,0.22)",
          fontSize: 10,
          fontWeight: 800,
          lineHeight: 1,
        }}
      >
        {button}
      </span>
      <span>{label}</span>
    </span>
  );
}

export function ProgressBar({
  progress,
  indeterminate = false,
}: {
  progress?: number;
  indeterminate?: boolean;
}) {
  const pct = indeterminate ? 45 : Math.max(4, Math.min(100, Math.round(progress ?? 0)));
  return (
    <div
      style={{
        width: "100%",
        height: 5,
        borderRadius: 999,
        background: "rgba(255,255,255,0.08)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: "100%",
          borderRadius: 999,
          background: `linear-gradient(90deg, ${UI_COLORS.accent}, ${UI_COLORS.green})`,
          transition: "width 180ms ease",
        }}
      />
    </div>
  );
}

export function EmptyState({
  icon,
  message,
  actionLabel,
  onAction,
  disabled = false,
}: {
  icon: ReactNode;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  disabled?: boolean;
}) {
  return (
    <Surface
      style={{
        padding: 20,
        background: UI_COLORS.surfaceSubtle,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        gap: 10,
      }}
    >
      <div style={{ fontSize: 24, opacity: 0.55 }}>{icon}</div>
      <div style={{ fontSize: 13, opacity: 0.78, maxWidth: 420, lineHeight: 1.5 }}>{message}</div>
      {actionLabel && onAction && (
        <DialogButton
          style={{ width: "auto", minWidth: 180, padding: "8px 18px", marginTop: 2 }}
          onClick={onAction}
          disabled={disabled}
        >
          {actionLabel}
        </DialogButton>
      )}
    </Surface>
  );
}

export function ConfirmDeleteModal({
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

function getPreviewBoxSize(type: ArtworkType, maxWidth: number, maxHeight: number) {
  const target = CROP_SIZE[type];
  const scale = Math.min(maxWidth / target.width, maxHeight / target.height);
  return {
    width: Math.max(44, Math.round(target.width * scale)),
    height: Math.max(22, Math.round(target.height * scale)),
  };
}

export function CroppedArtworkPreview({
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
    return () => {
      cancelled = true;
    };
  }, [dataUrl, type, crop.zoom, crop.offsetX, crop.offsetY]);

  return (
    <div
      style={{
        width: box.width,
        height: box.height,
        background: "rgba(0,0,0,0.28)",
        border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: 7,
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
