import { toaster } from "@decky/api";
import {
  DialogButton,
  Focusable,
  getGamepadNavigationTrees,
  PanelSection,
  PanelSectionRow,
  showModal,
  TextField,
} from "@decky/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { FaGoogle, FaHistory, FaMobileAlt, FaSearch, FaTrash } from "react-icons/fa";
import { CROP_SIZE } from "../constants";
import { artworkTypeLabel, getLanguage, t } from "../i18n";
import {
  applyArtwork,
  clearArtwork,
  cropToPngBase64,
  getImageDimensions,
  imageUrlToDataUrl,
} from "../services/artwork";
import {
  getPhoneInbox,
  startPhoneCompanion,
  stopPhoneCompanion,
  type PhoneInboxItem,
  type PhoneSession,
} from "../services/phoneCompanion";
import { getLargeSetting, getSetting, setLargeSetting, setSetting } from "../services/settings";
import { searchWebImages, withTimeout } from "../services/webSearch";
import type { AppliedArtworkRecord, ArtworkResult, ArtworkType, SearchMode } from "../types";
import { APP_VERSION } from "../version";
import { ArtworkEditorModal } from "./ArtworkEditorModal";
import { PhoneCompanionModal } from "./PhoneCompanionModal";
import {
  ConfirmDeleteModal,
  CroppedArtworkPreview,
  EmptyState,
  formatDate,
  keepFocusedElementVisible,
  KeyBadge,
  Pill,
  ProgressBar,
  SectionHeader,
  Surface,
  UI_COLORS,
} from "./ui";

const MIN_RESULT_IMAGE_SIZE = 151;
const MAX_SAVED_PHONE_ITEMS = 36;

const TYPES: ArtworkType[] = ["grid_p", "grid_l", "hero", "logo"];
const SEARCH_TYPE: ArtworkType = "grid_p";

function getOverview(appId: number): any {
  try {
    return window.appStore?.GetAppOverviewByAppID?.(appId) ?? window.appStore?.GetAppOverviewByGameID?.(String(appId));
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

function isDirectionButton(button: number, direction: "up" | "down" | "left" | "right") {
  const map = {
    up: [4, 9],
    right: [5, 12],
    down: [6, 10],
    left: [7, 11],
  } as const;
  return (map[direction] as readonly number[]).includes(button);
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

export default function ArtworkPage() {
  const appId = Number(window.location.pathname.split("/").filter(Boolean).pop() ?? 0);
  const overview = useMemo(() => getOverview(appId), [appId]);
  const fallbackName = overview?.display_name ?? overview?.sort_as ?? `App ${appId}`;

  const [query, setQuery] = useState(fallbackName);
  const [type, setType] = useState<ArtworkType>("grid_p");
  const [searchMode, setSearchMode] = useState<SearchMode>("smart");
  const allowAdult = true;
  const [webItems, setWebItems] = useState<ArtworkResult[]>([]);
  const [phoneItems, setPhoneItems] = useState<ArtworkResult[]>([]);
  const [searched, setSearched] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [busyProgress, setBusyProgress] = useState<number | undefined>(undefined);
  const [visibleCount, setVisibleCount] = useState(12);
  const [phoneSession, setPhoneSession] = useState<PhoneSession | null>(null);
  const [phoneLastId, setPhoneLastId] = useState(0);
  const searchFieldRef = useRef<any>(null);
  const searchFocusableRef = useRef<any>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const searchRunRef = useRef(0);
  const pendingFocusIndexRef = useRef<number | null>(null);
  const phoneLastIdRef = useRef(0);
  const phoneGalleryLoadedRef = useRef(false);
  const phoneCardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [activeTab, setActiveTab] = useState<"phone" | "web" | "history">("phone");
  const [appliedHistory, setAppliedHistory] = useState<AppliedArtworkRecord[]>([]);

  const openSearchKeyboard = () => {
    const input =
      searchFieldRef.current?.m_elInput ??
      (searchFocusableRef.current?.querySelector?.("input") as HTMLInputElement | null);
    if (input) {
      try { input.focus(); } catch { }
      try { input.click(); } catch { }
    }
    try {
      const vk = (window as any)?.SteamUIStore?.ActiveWindowInstance?.m_VirtualKeyboardManager;
      vk?.ShowVirtualKeyboard?.();
    } catch { }
  };

  useEffect(() => {
    const input =
      searchFieldRef.current?.m_elInput ??
      (searchFocusableRef.current?.querySelector?.("input") as HTMLInputElement | null);
    if (!input) return;

    const onCancel = (evt: Event) => {
      evt.stopPropagation();
      try { searchFocusableRef.current?.focus?.(); } catch { }
    };

    input.addEventListener("vgp_oncancel", onCancel);
    input.addEventListener("vgp_onok", onCancel);
    return () => {
      input.removeEventListener("vgp_oncancel", onCancel);
      input.removeEventListener("vgp_onok", onCancel);
    };
  }, []);

  const appliedTypes = useMemo(() => {
    const set = new Set<ArtworkType>();
    for (const record of appliedHistory) set.add(record.type);
    return set;
  }, [appliedHistory]);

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
    const groups = await Promise.all(TYPES.map((slot) => getSetting<AppliedArtworkRecord[]>(historyKey(appId, slot), [])));
    const combined = groups
      .flat()
      .filter((record) => record && typeof record === "object" && record.dataUrl)
      .sort((a, b) => b.savedAt - a.savedAt);
    setAppliedHistory(combined);
  }

  useEffect(() => {
    void reloadAppliedHistory();
  }, [appId]);

  const fail = (error: unknown) =>
    toaster.toast({
      title: t("artworkFinder"),
      body: error instanceof Error ? error.message : String(error),
    });

  async function doSearch(overrideMode?: SearchMode) {
    if (!query.trim()) return;
    const activeMode = overrideMode ?? searchMode;
    if (overrideMode && overrideMode !== searchMode) setSearchMode(overrideMode);
    const runId = Date.now();
    searchRunRef.current = runId;
    setBusy(true);
    setBusyLabel(t("searchingOnce"));
    setBusyProgress(undefined);
    setSearched(true);
    setWebItems([]);
    setSearchError("");
    setVisibleCount(12);

    try {
      const baseQuery = query.trim();
      const gameQuery = /\bgame\b/i.test(baseQuery) ? baseQuery : `${baseQuery} game`;
      const [primary, gameExtra] = await withTimeout(
        Promise.all([
          searchWebImages(baseQuery, SEARCH_TYPE, 40, allowAdult, activeMode),
          searchWebImages(gameQuery, SEARCH_TYPE, 40, allowAdult, activeMode),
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
      setBusyProgress(pool.length ? 4 : undefined);

      const filtered = await prepareResults(pool, (done, total, hidden) => {
        if (searchRunRef.current !== runId) return;
        setBusyLabel(t("loadingImageProgress", { done, total, hidden }));
        setBusyProgress(total > 0 ? Math.round((done / total) * 100) : 100);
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
        setBusyProgress(undefined);
      }
    }
  }

  async function chooseArtwork(item: ArtworkResult) {
    setBusy(true);
    setBusyLabel(t("openingEditor"));
    setBusyProgress(undefined);
    try {
      const nextDataUrl = item.previewDataUrl || (await imageUrlToDataUrl(item.url, item.pageUrl || ""));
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
          appliedTypes={appliedTypes}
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
      setBusyProgress(undefined);
    }
  }

  async function reapplyHistoryRecord(record: AppliedArtworkRecord) {
    if (busy) return;
    setBusy(true);
    setBusyLabel(t("applyingType", { type: artworkTypeLabel(record.type) }));
    setBusyProgress(undefined);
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
    await setSetting(
      historyKey(appId, record.type),
      existing.filter((x) => x.id !== record.id),
    );
    await reloadAppliedHistory();
  }

  function confirmClearAppliedType(targetType: ArtworkType) {
    if (busy) return;
    const label = artworkTypeLabel(targetType);
    const Content = ({ closeModal }: { closeModal?: () => void }) => (
      <ConfirmDeleteModal
        title={t("clearAppliedTitle", { type: label })}
        body={t("clearAppliedBody", { type: label })}
        onConfirm={() => void clearAppliedType(targetType)}
        closeModal={closeModal}
      />
    );
    showModal(<Content />);
  }

  async function clearAppliedType(targetType: ArtworkType) {
    if (busy) return;
    setBusy(true);
    setBusyLabel(t("removingType", { type: artworkTypeLabel(targetType) }));
    setBusyProgress(undefined);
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
    } catch {
      // ignore focus tree errors
    }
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
        focusArtworkTab("phone", event, phoneCardRefs.current[index]);
        return;
      }
      next = index - columns;
    } else if (isDirectionButton(button, "down")) next = index + columns;
    else if (isDirectionButton(button, "left")) next = index % columns === 0 ? index : index - 1;
    else if (isDirectionButton(button, "right")) next = index % columns === columns - 1 ? index : index + 1;
    else return;

    if (next < 0 || next >= phoneItems.length || next === index) return;
    focusPhoneTarget(phoneCardRefs.current[next], event);
  }

  async function phoneEntryToArtwork(entry: PhoneInboxItem): Promise<ArtworkResult | null> {
    try {
      const dataUrl =
        entry.kind === "data_url"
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
      const session = phoneSession ?? (await startPhoneCompanion(query.trim(), getLanguage()));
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

  const renderGrid = (list: ArtworkResult[], kind: "phone" | "web", limit = list.length) => (
    <PanelSectionRow>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12, width: "100%" }}>
        {list.slice(0, limit).map((item, index) => (
          <div key={String(item.id)} {...(kind === "web" ? { "data-artwork-result-index": index } : {})} style={{ minWidth: 0 }}>
            {kind === "phone" ? (
              <Surface style={{ padding: 8, position: "relative" }}>
                <Focusable
                  ref={(el) => {
                    phoneCardRefs.current[index] = el;
                  }}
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
                    height: 236,
                    padding: 8,
                    boxSizing: "border-box",
                    borderRadius: 10,
                    background: "rgba(0,0,0,0.18)",
                    scrollMarginTop: 110,
                    scrollMarginBottom: 84,
                  }}
                >
                  <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
                    <div
                      style={{
                        position: "relative",
                        minHeight: 0,
                        flex: 1,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "rgba(0,0,0,0.32)",
                        borderRadius: 8,
                        overflow: "hidden",
                      }}
                    >
                      <PreviewImage item={item} />
                      {item.width > 0 && item.height > 0 && (
                        <div
                          style={{
                            position: "absolute",
                            bottom: 6,
                            right: 6,
                            padding: "2px 6px",
                            borderRadius: 6,
                            background: "rgba(10,14,20,0.78)",
                            fontSize: 10,
                            fontWeight: 600,
                          }}
                        >
                          {item.width}×{item.height}
                        </div>
                      )}
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 11, opacity: 0.72, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {item.title || t("phone")}
                      </span>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                        <KeyBadge button="A" label={t("editLower")} />
                        <KeyBadge button="X" label={t("deleteLower")} />
                      </div>
                    </div>
                  </div>
                </Focusable>
              </Surface>
            ) : (
              <Surface style={{ padding: 8 }}>
                <DialogButton
                  style={{ width: "100%", padding: 8, height: 248, overflow: "hidden", scrollMarginTop: 110, scrollMarginBottom: 84 }}
                  onClick={() => void chooseArtwork(item)}
                >
                  <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
                    <div
                      style={{
                        position: "relative",
                        minHeight: 0,
                        flex: 1,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "rgba(0,0,0,0.32)",
                        borderRadius: 8,
                        overflow: "hidden",
                      }}
                    >
                      <PreviewImage item={item} />
                      {item.width > 0 && item.height > 0 && (
                        <div
                          style={{
                            position: "absolute",
                            bottom: 6,
                            right: 6,
                            padding: "2px 6px",
                            borderRadius: 6,
                            background: "rgba(10,14,20,0.78)",
                            fontSize: 10,
                            fontWeight: 600,
                          }}
                        >
                          {item.width}×{item.height}
                        </div>
                      )}
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 11, opacity: 0.72 }}>{item.source || t("web")}</span>
                      <KeyBadge button="A" label={t("chooseTypeCrop")} />
                    </div>
                  </div>
                </DialogButton>
              </Surface>
            )}
          </div>
        ))}
      </div>
    </PanelSectionRow>
  );

  const tabButtonStyle = (active: boolean) => ({
    width: "100%",
    border: active ? `1px solid ${UI_COLORS.accentBorder}` : "1px solid transparent",
    background: active ? UI_COLORS.accentSoft : undefined,
    opacity: active ? 1 : 0.65,
    fontWeight: active ? 700 : 500,
  });

  return (
    <div
      onFocusCapture={(e) => keepFocusedElementVisible(e.target)}
      style={{
        height: "100vh",
        overflowY: "auto",
        boxSizing: "border-box",
        padding: "56px 18px 104px",
        maxWidth: 980,
        margin: "0 auto",
        WebkitOverflowScrolling: "touch",
      }}
    >
      {/* Header Banner */}
      <Surface style={{ marginBottom: 14, padding: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1 }}>{fallbackName}</div>
            <div style={{ opacity: 0.66, fontSize: 12, marginTop: 4 }}>
              {t("artworkFinder")} · AppID {appId}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <Pill tone={appliedTypes.size > 0 ? "success" : "default"}>
              {t("appliedSlotsBadge", { done: appliedTypes.size, total: TYPES.length })}
            </Pill>
            {phoneSession && (
              <Pill tone="accent">
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: UI_COLORS.green }} />
                {phoneSession.ip}:{phoneSession.port}
              </Pill>
            )}
            <Pill tone="accent">v{APP_VERSION}</Pill>
          </div>
        </div>
      </Surface>

      {/* Search & Phone Bar */}
      <PanelSection>
        <Surface style={{ marginBottom: 14 }}>
          <SectionHeader title={t("search")} description={t("phoneCompanionDescription")} />
          <PanelSectionRow>
            <div style={{ width: "100%", display: "grid", gap: 10 }}>
              <Focusable
                flow-children="horizontal"
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  boxSizing: "border-box",
                }}
              >
                <Focusable
                  ref={searchFocusableRef}
                  onActivate={openSearchKeyboard}
                  onClick={openSearchKeyboard}
                  noFocusRing
                  style={{ flex: 1, minWidth: 0 }}
                >
                  <TextField
                    // @ts-ignore: ref exposes underlying m_elInput on Steam TextField
                    ref={searchFieldRef}
                    focusOnMount={false}
                    spellCheck={false}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !busy && query.trim()) void doSearch();
                    }}
                    placeholder={t("gameNamePlaceholder")}
                    bShowClearAction
                  />
                </Focusable>
                <DialogButton
                  style={{ width: 46, minWidth: 46, height: 40, padding: 0, flexShrink: 0, scrollMarginTop: 116, scrollMarginBottom: 84 }}
                  disabled={busy || !query.trim()}
                  onClick={() => void doSearch()}
                >
                  <FaSearch />
                </DialogButton>
                <DialogButton
                  style={{
                    width: 46,
                    minWidth: 46,
                    height: 40,
                    padding: 0,
                    flexShrink: 0,
                    border: searchMode === "google" ? `1px solid ${UI_COLORS.accentBorder}` : "1px solid transparent",
                    background: searchMode === "google" ? UI_COLORS.accentSoft : undefined,
                    scrollMarginTop: 116,
                    scrollMarginBottom: 84,
                  }}
                  disabled={busy || !query.trim()}
                  onClick={() => void doSearch("google")}
                >
                  <FaGoogle />
                </DialogButton>
                <DialogButton
                  style={{
                    width: 46,
                    minWidth: 46,
                    height: 40,
                    padding: 0,
                    flexShrink: 0,
                    border: phoneSession ? `1px solid ${UI_COLORS.greenBorder}` : "1px solid transparent",
                    background: phoneSession ? UI_COLORS.greenSoft : undefined,
                    scrollMarginTop: 116,
                    scrollMarginBottom: 84,
                  }}
                  onClick={() => void openPhoneCompanion()}
                >
                  <FaMobileAlt />
                </DialogButton>
              </Focusable>

              <Focusable
                flow-children="horizontal"
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
                  gap: 6,
                  width: "100%",
                }}
              >
                {(
                  [
                    { id: "smart", label: "Smart" },
                    { id: "google", label: "Google" },
                    { id: "steam", label: "Steam" },
                    { id: "dlsite", label: "DLsite" },
                    { id: "brave", label: "Brave" },
                  ] as Array<{ id: SearchMode; label: string }>
                ).map((source) => {
                  const active = searchMode === source.id;
                  return (
                    <DialogButton
                      key={source.id}
                      style={{
                        width: "100%",
                        minWidth: 0,
                        padding: "6px 6px",
                        fontSize: 12,
                        border: active ? `1px solid ${UI_COLORS.accentBorder}` : "1px solid transparent",
                        background: active ? UI_COLORS.accentSoft : undefined,
                        opacity: active ? 1 : 0.68,
                        fontWeight: active ? 700 : 500,
                      }}
                      disabled={busy}
                      onClick={() => {
                        setSearchMode(source.id);
                        if (query.trim()) void doSearch(source.id);
                      }}
                    >
                      {source.label}
                    </DialogButton>
                  );
                })}
              </Focusable>

              {busy && (
                <div style={{ display: "grid", gap: 6 }}>
                  <ProgressBar progress={busyProgress} indeterminate={busyProgress === undefined} />
                  <div style={{ fontSize: 12, opacity: 0.78, paddingLeft: 2 }}>{busyLabel || t("working")}</div>
                </div>
              )}

              {!busy && searchError && (
                <div style={{ fontSize: 12, color: "#fca5a5", paddingLeft: 2 }}>{searchError}</div>
              )}

              {!busy && !searchError && phoneSession && (
                <div style={{ fontSize: 12, opacity: 0.76, paddingLeft: 2 }}>
                  {t("phoneReady", { ip: phoneSession.ip, port: phoneSession.port })}
                </div>
              )}
            </div>
          </PanelSectionRow>
        </Surface>
      </PanelSection>

      {/* Artwork Library Tabs & Content */}
      <div ref={resultsRef} style={{ scrollMarginTop: 116 }}>
        <PanelSection>
          <Surface>
            <SectionHeader title={t("artworkLibrary")} description={t("artworkLibraryDescription")} />

            <Focusable
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                gap: 8,
                width: "100%",
                marginBottom: 14,
              }}
            >
              <div data-artwork-tab="phone">
                <DialogButton style={tabButtonStyle(activeTab === "phone")} onClick={() => setActiveTab("phone")}>
                  {t("phone")} · {phoneItems.length}
                </DialogButton>
              </div>
              <div data-artwork-tab="web">
                <DialogButton style={tabButtonStyle(activeTab === "web")} onClick={() => setActiveTab("web")}>
                  {t("web")} · {webItems.length}
                </DialogButton>
              </div>
              <div data-artwork-tab="history">
                <DialogButton style={tabButtonStyle(activeTab === "history")} onClick={() => setActiveTab("history")}>
                  {t("history")} · {appliedHistory.length}
                </DialogButton>
              </div>
            </Focusable>

            {activeTab === "phone" && (
              <>
                <SectionHeader
                  title={t("fromPhone")}
                  description={t("fromPhoneDescription")}
                  right={
                    phoneItems.length > 0 ? (
                      <DialogButton style={{ width: 46, minWidth: 46, height: 40, padding: 0 }} onClick={clearPhoneItems}>
                        <FaTrash />
                        <span
                          style={{
                            position: "absolute",
                            width: 1,
                            height: 1,
                            padding: 0,
                            margin: -1,
                            overflow: "hidden",
                            clip: "rect(0, 0, 0, 0)",
                            whiteSpace: "nowrap",
                            border: 0,
                          }}
                        >
                          {t("clearAll")}
                        </span>
                      </DialogButton>
                    ) : undefined
                  }
                />
                {phoneItems.length > 0 ? (
                  renderGrid(phoneItems, "phone")
                ) : (
                  <EmptyState
                    icon={<FaMobileAlt />}
                    message={t("noPhoneImages")}
                    actionLabel={t("openPhoneCompanion")}
                    onAction={() => void openPhoneCompanion()}
                  />
                )}
              </>
            )}

            {activeTab === "web" && (
              <>
                <SectionHeader title={t("webResults")} description={t("webResultsDescription")} />
                {webItems.length > 0 ? (
                  renderGrid(webItems, "web", visibleCount)
                ) : (
                  <EmptyState
                    icon={<FaSearch />}
                    message={searched ? t("noUsableWebImages") : t("searchToLoad")}
                    actionLabel={t("startWebSearch")}
                    onAction={() => void doSearch()}
                    disabled={busy || !query.trim()}
                  />
                )}
                {visibleCount < webItems.length && (
                  <PanelSectionRow>
                    <DialogButton style={{ width: "100%", scrollMarginTop: 110, scrollMarginBottom: 84 }} onClick={showMoreResults}>
                      {t("showMore")} ({webItems.length - visibleCount})
                    </DialogButton>
                  </PanelSectionRow>
                )}
              </>
            )}

            {activeTab === "history" && (
              <>
                <SectionHeader title={t("appliedByType")} description={t("appliedByTypeDescription")} />
                <Focusable
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                    gap: 10,
                    width: "100%",
                    marginBottom: 16,
                  }}
                >
                  {TYPES.map((targetType) => {
                    const current = appliedHistory.find((record) => record.type === targetType) ?? null;
                    return (
                      <Surface key={targetType} style={{ padding: 10 }}>
                        <div style={{ display: "grid", gap: 8 }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <div style={{ fontSize: 13, fontWeight: 700 }}>{artworkTypeLabel(targetType)}</div>
                              <Pill tone={current ? "success" : "default"}>
                                {current ? t("slotApplied") : t("slotEmpty")}
                              </Pill>
                            </div>
                            <div style={{ fontSize: 10, opacity: 0.6 }}>
                              {CROP_SIZE[targetType].width}×{CROP_SIZE[targetType].height}
                            </div>
                          </div>
                          <div style={{ display: "flex", justifyContent: "center" }}>
                            {current ? (
                              <CroppedArtworkPreview
                                dataUrl={current.dataUrl}
                                type={current.type}
                                crop={current.crop}
                                maxWidth={210}
                                maxHeight={92}
                              />
                            ) : (
                              <div
                                style={{
                                  width: "100%",
                                  height: 70,
                                  borderRadius: 8,
                                  background: "rgba(0,0,0,0.20)",
                                  border: "1px dashed rgba(255,255,255,0.10)",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontSize: 11,
                                  opacity: 0.55,
                                }}
                              >
                                {t("noSavedPreview")}
                              </div>
                            )}
                          </div>
                          <DialogButton
                            style={{ width: "100%" }}
                            onClick={() => confirmClearAppliedType(targetType)}
                            disabled={busy}
                          >
                            {t("clearApplied", { type: artworkTypeLabel(targetType) })}
                          </DialogButton>
                        </div>
                      </Surface>
                    );
                  })}
                </Focusable>

                <SectionHeader title={t("appliedHistory")} description={t("appliedHistoryDescription")} />
                {appliedHistory.length === 0 ? (
                  <EmptyState icon={<FaHistory />} message={t("noAppliedHistory")} />
                ) : (
                  <Focusable style={{ display: "grid", gap: 10, width: "100%" }}>
                    {appliedHistory.map((record) => (
                      <Surface key={record.id} style={{ padding: 10 }}>
                        <div style={{ display: "grid", gridTemplateColumns: "104px minmax(0, 1fr) auto", gap: 10, alignItems: "center" }}>
                          <CroppedArtworkPreview
                            dataUrl={record.dataUrl}
                            type={record.type}
                            crop={record.crop}
                            maxWidth={104}
                            maxHeight={64}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 700 }}>{artworkTypeLabel(record.type)}</div>
                            <div style={{ fontSize: 11, opacity: 0.68, marginTop: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {record.item.title || record.item.source || t("savedArtwork")}
                            </div>
                            <div style={{ fontSize: 11, opacity: 0.56, marginTop: 2 }}>{formatDate(record.savedAt)}</div>
                          </div>
                          <div style={{ display: "flex", gap: 6 }}>
                            <DialogButton
                              style={{ width: 76, minWidth: 76 }}
                              onClick={() => void reapplyHistoryRecord(record)}
                              disabled={busy}
                            >
                              {t("apply")}
                            </DialogButton>
                            <DialogButton
                              style={{ width: 44, minWidth: 44, padding: 0 }}
                              onClick={() => void deleteHistoryRecord(record)}
                            >
                              <FaTrash />
                            </DialogButton>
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
    </div>
  );
}
