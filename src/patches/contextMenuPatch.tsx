import {
  afterPatch,
  fakeRenderComponent,
  findInReactTree,
  findInTree,
  findModuleByExport,
  MenuItem,
  Navigation,
  type Export,
  type Patch,
} from "@decky/ui";
import type { FC } from "react";
import { t } from "../i18n";

const KEY = "nsaf-find-artwork";

function isAppContextMenu(items: any[]): boolean {
  if (!items?.length) return false;
  return !!findInReactTree(items, (x) => x?.props?.onSelected?.toString?.().includes("launchSource"));
}

function insertItem(items: any[], appId: number): void {
  const old = items.findIndex((x: any) => x?.key === KEY);
  if (old >= 0) items.splice(old, 1);

  const propertiesIndex = items.findIndex((item) =>
    findInReactTree(item, (x) => x?.onSelected?.toString?.().includes("AppProperties")),
  );
  const index = propertiesIndex >= 0 ? propertiesIndex : items.length;
  items.splice(index, 0, (
    <MenuItem key={KEY} onSelected={() => Navigation.Navigate(`/nonsteam-artwork/${appId}`)}>
      {t("findArtwork")}
    </MenuItem>
  ));
}

function patchItems(items: any[], appId: number): void {
  let current = appId;
  const parentOverview = items.find((x: any) => x?._owner?.pendingProps?.overview?.appid);
  if (parentOverview?._owner?.pendingProps?.overview?.appid) current = parentOverview._owner.pendingProps.overview.appid;
  const found = findInTree(items, (x) => x?.app?.appid, { walkable: ["props", "children"] }) as any;
  if (found?.app?.appid) current = found.app.appid;
  insertItem(items, current);
}

export function contextMenuPatch(LibraryContextMenu: any): { unpatch: () => void } {
  const patches: { outer?: Patch; inner?: Patch; unpatch: () => void } = { unpatch: () => undefined };
  patches.outer = afterPatch(LibraryContextMenu.prototype, "render", (_args: unknown[], component: any) => {
    let appId = component?._owner?.pendingProps?.overview?.appid ?? 0;
    if (!appId) {
      const found = findInTree(component?.props?.children, (x) => x?.app?.appid, { walkable: ["props", "children"] }) as any;
      appId = found?.app?.appid ?? 0;
    }

    if (!patches.inner) {
      patches.inner = afterPatch(component, "type", (_a: unknown[], ret: any) => {
        afterPatch(ret.type.prototype, "render", (_b: unknown[], ret2: any) => {
          const menuItems = ret2?.props?.children?.[0];
          if (Array.isArray(menuItems) && isAppContextMenu(menuItems)) patchItems(menuItems, appId);
          return ret2;
        });
        return ret;
      });
    } else if (Array.isArray(component?.props?.children)) {
      insertItem(component.props.children, appId);
    }
    return component;
  });
  patches.unpatch = () => {
    patches.outer?.unpatch();
    patches.inner?.unpatch();
  };
  return patches;
}

export const LibraryContextMenu = fakeRenderComponent(
  Object.values(
    findModuleByExport((e: Export) => e?.toString?.().includes("().LibraryContextMenu")),
  ).find((sibling: any) => sibling?.toString?.().includes("navigator:")) as FC,
).type;
