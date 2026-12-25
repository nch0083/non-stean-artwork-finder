import {
  afterPatch,
  findInReactTree,
  findInTree,
  findVar,
  MenuItem,
  Navigation,
  type Patch,
} from "@decky/ui";
import { t } from "../i18n";

const KEY = "nsaf-find-artwork";

function isOpeningAppContextMenu(items: any[]): boolean {
  if (!Array.isArray(items) || !items.length) return false;
  return !!findInReactTree(
    items,
    (x) => x?.props?.onSelected && x.props.onSelected.toString().includes("launchSource"),
  );
}

function removeDuplicateItem(items: any[]): void {
  const existingIdx = items.findIndex((x: any) => x?.key === KEY);
  if (existingIdx !== -1) items.splice(existingIdx, 1);
}

function spliceArtworkItem(children: any[], appId: number): void {
  if (!Array.isArray(children) || !appId) return;
  removeDuplicateItem(children);

  const propertiesMenuItemIdx = children.findIndex((item) =>
    findInReactTree(item, (x) => x?.onSelected && x.onSelected.toString().includes("AppProperties")),
  );
  // Submenus (e.g. "Manage") do not have "Properties...", so leave them untouched.
  if (propertiesMenuItemIdx === -1) return;

  children.splice(
    propertiesMenuItemIdx,
    0,
    <MenuItem
      key={KEY}
      onSelected={() => {
        Navigation.Navigate(`/nonsteam-artwork/${appId}`);
      }}
    >
      {t("findArtwork")}
    </MenuItem>,
  );
}

function resolveAppId(items: any[], fallbackAppId: number): number {
  let updatedAppId = fallbackAppId;

  const parentOverview = items.find(
    (x: any) =>
      x?._owner?.pendingProps?.overview?.appid &&
      x._owner.pendingProps.overview.appid !== fallbackAppId,
  );
  if (parentOverview?._owner?.pendingProps?.overview?.appid) {
    updatedAppId = parentOverview._owner.pendingProps.overview.appid;
  }

  // Latest Steam Client (React 19 / Oct 2025+) stores app overview in props/children tree.
  if (updatedAppId === fallbackAppId) {
    const foundApp = findInTree(items, (x) => x?.app?.appid, {
      walkable: ["props", "children"],
    }) as any;
    if (foundApp?.app?.appid) {
      updatedAppId = foundApp.app.appid;
    }
  }

  return updatedAppId;
}

function patchMenuItems(menuItems: any[], appId: number): void {
  const resolved = resolveAppId(menuItems, appId);
  spliceArtworkItem(menuItems, resolved);
}

export function contextMenuPatch(LibraryContextMenu: any): { unpatch: () => void } {
  const patches: { outer?: Patch; inner?: Patch; unpatch: () => void } = {
    unpatch: () => undefined,
  };

  if (!LibraryContextMenu?.prototype?.render) {
    console.warn("[NonSteam Artwork Finder] LibraryContextMenu not found; skipping context menu patch.");
    return patches;
  }

  patches.outer = afterPatch(
    LibraryContextMenu.prototype,
    "render",
    (_args: Record<string, unknown>[], component: any) => {
      let appId = 0;
      if (component?._owner?.pendingProps?.overview?.appid) {
        appId = component._owner.pendingProps.overview.appid;
      } else {
        const foundApp = findInTree(component?.props?.children, (x) => x?.app?.appid, {
          walkable: ["props", "children"],
        }) as any;
        if (foundApp?.app?.appid) {
          appId = foundApp.app.appid;
        }
      }

      if (!patches.inner && component?.type) {
        patches.inner = afterPatch(component, "type", (_a: any, ret: any) => {
          if (!ret?.type?.prototype) return ret;

          // Initial context menu render
          afterPatch(ret.type.prototype, "render", (_b: any, ret2: any) => {
            const menuItems = ret2?.props?.children?.[0];
            if (!isOpeningAppContextMenu(menuItems)) return ret2;
            try {
              removeDuplicateItem(menuItems);
            } catch {
              return ret2;
            }
            patchMenuItems(menuItems, appId);
            return ret2;
          });

          // Steam refreshes app overview while menu is open
          afterPatch(
            ret.type.prototype,
            "shouldComponentUpdate",
            ([nextProps]: any, shouldUpdate: any) => {
              try {
                if (Array.isArray(nextProps?.children)) {
                  removeDuplicateItem(nextProps.children);
                }
              } catch {
                return shouldUpdate;
              }

              if (shouldUpdate === true && Array.isArray(nextProps?.children)) {
                patchMenuItems(nextProps.children, appId);
              }
              return shouldUpdate;
            },
          );

          return ret;
        });
      } else if (Array.isArray(component?.props?.children)) {
        spliceArtworkItem(component.props.children, appId);
      }

      return component;
    },
  );

  patches.unpatch = () => {
    patches.outer?.unpatch();
    patches.inner?.unpatch();
  };

  return patches;
}

/**
 * Locate Steam's LibraryContextMenu via @decky/ui v5 findVar (React 19 compatible).
 */
export const LibraryContextMenu = findVar(
  (variable) =>
    variable?.prototype?.AddToNewCollection &&
    variable?.prototype?.AddToFavorites &&
    variable?.prototype?.BuildManageSubmenu,
);
