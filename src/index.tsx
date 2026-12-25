import { definePlugin, routerHook } from "@decky/api";
import { quickAccessMenuClasses } from "@decky/ui";
import { useEffect, useState } from "react";
import { FaImages } from "react-icons/fa";
import ArtworkPage from "./components/ArtworkPage";
import Settings from "./components/Settings";
import { t } from "./i18n";
import { contextMenuPatch, LibraryContextMenu } from "./patches/contextMenuPatch";

function LocalizedTitle() {
  const [, forceRender] = useState(0);
  useEffect(() => {
    const handler = () => forceRender((n) => n + 1);
    window.addEventListener("nsaf-language-change", handler);
    return () => window.removeEventListener("nsaf-language-change", handler);
  }, []);
  return <div className={quickAccessMenuClasses.Title}>{t("pluginTitle")}</div>;
}

export default definePlugin(() => {
  routerHook.addRoute("/nonsteam-artwork/:appid", ArtworkPage, { exact: true });
  const menuPatch = contextMenuPatch(LibraryContextMenu);

  return {
    name: t("pluginName"),
    titleView: <LocalizedTitle />,
    content: <Settings />,
    icon: <FaImages />,
    onDismount() {
      routerHook.removeRoute("/nonsteam-artwork/:appid");
      menuPatch?.unpatch();
    },
  };
});
