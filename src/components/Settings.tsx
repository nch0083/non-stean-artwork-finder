import { DialogButton, Focusable, PanelSection, PanelSectionRow } from "@decky/ui";
import { useEffect, useState } from "react";
import { FaCheck } from "react-icons/fa";
import { getLanguagePreference, setLanguagePreference, t, type LanguagePreference } from "../i18n";
import { APP_VERSION } from "../version";
import { Pill, UI_COLORS } from "./ui";

const LANGUAGE_OPTIONS: Array<{
  value: LanguagePreference;
  labelKey: "languageAuto" | "languageKorean" | "languageEnglish" | "languageJapanese";
}> = [
  { value: "auto", labelKey: "languageAuto" },
  { value: "ko", labelKey: "languageKorean" },
  { value: "en", labelKey: "languageEnglish" },
  { value: "ja", labelKey: "languageJapanese" },
];

export default function Settings() {
  const [language, setLanguage] = useState<LanguagePreference>(() => getLanguagePreference());
  const [, forceRender] = useState(0);

  useEffect(() => {
    const handler = () => forceRender((n) => n + 1);
    window.addEventListener("nsaf-language-change", handler);
    return () => window.removeEventListener("nsaf-language-change", handler);
  }, []);

  function chooseLanguage(value: LanguagePreference) {
    setLanguage(value);
    setLanguagePreference(value);
    forceRender((n) => n + 1);
  }

  return (
    <>
      <PanelSection title={t("pluginTitle")}>
        <PanelSectionRow>
          <div style={{ width: "100%", display: "grid", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>{t("pluginName")}</span>
              <Pill tone="accent">v{APP_VERSION}</Pill>
            </div>
            <div style={{ opacity: 0.8, fontSize: 12, lineHeight: 1.5 }}>{t("settingsIntro")}</div>
          </div>
        </PanelSectionRow>
      </PanelSection>

      <PanelSection title={t("language")}>
        <PanelSectionRow>
          <div style={{ width: "100%" }}>
            <div style={{ opacity: 0.72, fontSize: 12, lineHeight: 1.45, marginBottom: 10 }}>
              {t("languageDescription")}
            </div>
            <Focusable style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, width: "100%" }}>
              {LANGUAGE_OPTIONS.map((option) => {
                const active = language === option.value;
                return (
                  <DialogButton
                    key={option.value}
                    style={{
                      width: "100%",
                      minWidth: 0,
                      padding: "8px 10px",
                      border: active ? `1px solid ${UI_COLORS.accentBorder}` : "1px solid transparent",
                      background: active ? UI_COLORS.accentSoft : undefined,
                      opacity: active ? 1 : 0.68,
                    }}
                    onClick={() => chooseLanguage(option.value)}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                      {active && <FaCheck style={{ fontSize: 10, color: UI_COLORS.accent }} />}
                      {t(option.labelKey)}
                    </span>
                  </DialogButton>
                );
              })}
            </Focusable>
          </div>
        </PanelSectionRow>
      </PanelSection>

      <PanelSection title={t("howToUseTitle")}>
        <PanelSectionRow>
          <div
            style={{
              width: "100%",
              display: "grid",
              gap: 8,
              padding: 10,
              borderRadius: 10,
              background: UI_COLORS.surfaceSubtle,
              border: `1px solid ${UI_COLORS.border}`,
              fontSize: 12,
              lineHeight: 1.45,
            }}
          >
            <div style={{ opacity: 0.85 }}>1. {t("howToUseStep1")}</div>
            <div style={{ opacity: 0.85 }}>2. {t("howToUseStep2")}</div>
            <div style={{ opacity: 0.85 }}>3. {t("howToUseStep3")}</div>
          </div>
        </PanelSectionRow>
      </PanelSection>
    </>
  );
}
