import { DialogButton, Focusable, PanelSection, PanelSectionRow } from "@decky/ui";
import { useEffect, useState } from "react";
import { getLanguagePreference, setLanguagePreference, t, type LanguagePreference } from "../i18n";
import { APP_VERSION } from "../version";

const LANGUAGE_OPTIONS: Array<{ value: LanguagePreference; labelKey: "languageAuto" | "languageKorean" | "languageEnglish" | "languageJapanese" }> = [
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
      <PanelSection title={`${t("pluginTitle")} v${APP_VERSION}`}>
        <PanelSectionRow>
          <div style={{ opacity: 0.85, lineHeight: 1.5 }}>{t("settingsIntro")}</div>
        </PanelSectionRow>
      </PanelSection>
      <PanelSection title={t("language")}>
        <PanelSectionRow>
          <div style={{ width: "100%" }}>
            <div style={{ opacity: 0.72, lineHeight: 1.45, marginBottom: 10 }}>{t("languageDescription")}</div>
            <Focusable style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, width: "100%" }}>
              {LANGUAGE_OPTIONS.map((option) => (
                <DialogButton
                  key={option.value}
                  style={{ width: "100%", minWidth: 0, opacity: language === option.value ? 1 : 0.58 }}
                  onClick={() => chooseLanguage(option.value)}
                >
                  {t(option.labelKey)}
                </DialogButton>
              ))}
            </Focusable>
          </div>
        </PanelSectionRow>
      </PanelSection>
    </>
  );
}
