# NonSteam Artwork Finder v0.13.0

Decky Loader plugin for SteamOS / Steam Deck to find, transfer from your phone, crop with a controller, and apply custom artwork (**Capsule / Wide / Hero / Logo**) for non-Steam and Steam games.

## What's New in v0.13.0

### Latest SteamOS & Decky Loader Compatibility
- **Steam Client (React 19) & `@decky/ui` v5 support**: Replaced legacy `fakeRenderComponent`/`findModuleByExport` `LibraryContextMenu` discovery with `@decky/ui` v5 `findVar` + `shouldComponentUpdate` patching and submenu guards.
- **Decky SDK upgrade**: Updated to `@decky/ui` `^5.0.4`, `@decky/api` `^1.2.0`, `rollup` `^4.71.1`, and `typescript` `^5.9.3`.
- **Python 3.12+ / SteamOS 3.8+ backend**: Replaced deprecated `asyncio.get_event_loop()` with `asyncio.get_running_loop()`, improved offline LAN IP discovery, and ensured clean socket teardown on unload.
- **Offline SVG QR Code**: Bundled `qrcode.react` so phone pairing QR codes render instantaneously without external internet APIs.

### UI & UX Improvements
- **Modularized components**: Split the frontend into `ArtworkPage`, `ArtworkEditorModal`, `PhoneCompanionModal`, `Settings`, and shared SteamOS-native `ui` primitives.
- **Header & Status**: Displays game title, AppID, applied slot progress (`N/4`), and active phone companion status at a glance.
- **Accented Tabs & Empty States**: Clear active tab highlights with counts, visual progress bar during web search/validation, and direct CTA buttons in empty states.
- **Crop Editor Enhancements**: Added a 3×3 rule-of-thirds overlay in active crop mode, aspect-ratio tags with applied checkmarks on slot selectors, and a live zoom indicator bar.
- **History & Safety**: Localized per-slot clear buttons (`t("clearApplied", ...)`) with confirmation dialogs and Applied/Empty slot status badges.
- **Phone Companion Mobile Web UI**: Refined touch-friendly upload zone, per-file size badges, and animated upload progress bar.

## Build & Install

```sh
sh build-release.sh
```

Build and install directly to Decky Loader on Steam Deck:

```sh
sh build-release.sh --install
```

Or install the generated `release/NonSteamArtworkFinder-v0.13.0.zip` via **Decky → Settings → Developer → Install Plugin from ZIP**.

## Multilingual Support

- Supports **Korean (한국어) / English / Japanese (日本語)** with automatic system language detection and manual override in the QAM plugin settings.
