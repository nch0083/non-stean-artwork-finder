import { ModalRoot } from "@decky/ui";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { t } from "../i18n";
import { getPhoneStatus, type PhoneSession, type PhoneStatus } from "../services/phoneCompanion";
import { Pill, SectionHeader, Surface, UI_COLORS } from "./ui";

export function PhoneCompanionModal({
  session,
  closeModal,
}: {
  session: PhoneSession;
  closeModal?: () => void;
}) {
  const [status, setStatus] = useState<PhoneStatus>({ connected: false, device: "", received_total: 0 });

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const next = await getPhoneStatus();
        if (!cancelled) setStatus(next);
      } catch {
        // ignore transient polling errors
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <ModalRoot onCancel={() => closeModal?.()}>
      <div style={{ width: "min(600px, 92vw)", padding: "20px 16px 18px", boxSizing: "border-box" }}>
        <Surface style={{ padding: 18 }}>
          <SectionHeader
            title={t("phoneCompanion")}
            description={t("phoneCompanionDescription")}
            right={
              <Pill tone={status.connected ? "success" : "default"}>
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    background: status.connected ? UI_COLORS.green : "rgba(255,255,255,0.45)",
                  }}
                />
                {status.connected ? t("phoneConnected") : t("phoneWaiting")}
              </Pill>
            }
          />
          <div style={{ display: "grid", gridTemplateColumns: "196px minmax(0, 1fr)", gap: 18, alignItems: "center" }}>
            <div
              style={{
                width: 196,
                height: 196,
                borderRadius: 14,
                padding: 10,
                boxSizing: "border-box",
                background: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
              }}
            >
              <QRCodeSVG value={session.url} size={176} level="M" bgColor="#ffffff" fgColor="#0c1117" />
            </div>
            <div style={{ minWidth: 0, display: "grid", gap: 10 }}>
              <div>
                <div style={{ fontSize: 11, opacity: 0.65, textTransform: "uppercase", letterSpacing: "0.4px" }}>
                  {t("openPhoneAddress")}
                </div>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    marginTop: 5,
                    padding: "8px 10px",
                    borderRadius: 10,
                    background: "rgba(0,0,0,0.28)",
                    border: "1px solid rgba(255,255,255,0.08)",
                    wordBreak: "break-all",
                    lineHeight: 1.35,
                  }}
                >
                  {session.url}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <Pill tone="accent">{t("pair", { code: session.pair_code })}</Pill>
                <Pill>{session.ip}:{session.port}</Pill>
                <Pill>{t("offlineQrReady")}</Pill>
              </div>
              {status.connected && (
                <div
                  style={{
                    fontSize: 12,
                    padding: "7px 10px",
                    borderRadius: 10,
                    background: UI_COLORS.greenSoft,
                    border: `1px solid ${UI_COLORS.greenBorder}`,
                    color: "#ccfbe0",
                    lineHeight: 1.45,
                  }}
                >
                  {t("phoneConnectedDetail", { device: status.device || t("phoneDevice"), count: status.received_total })}
                </div>
              )}
              <div style={{ fontSize: 12, opacity: 0.74, lineHeight: 1.5 }}>{t("phoneSteps")}</div>
            </div>
          </div>
        </Surface>
      </div>
    </ModalRoot>
  );
}
