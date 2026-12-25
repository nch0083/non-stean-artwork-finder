# NonSteam Artwork Finder v0.11.0

## v0.12.2
- Fixed Decky TypeScript build error caused by unsupported `title`/`aria-label` props on `DialogButton`.
- Kept the clear-all button icon-only while preserving hidden descriptive text inside the button.


## Multilingual UI update

- Added **Korean / English / Japanese** UI translations.
- Default language is **Auto**: Korean for `ko`, Japanese for `ja`, and English for other system languages.
- Added a plugin setting to choose **Auto / 한국어 / English / 日本語** manually.
- Localized the game context-menu action, Artwork Finder page, crop editor, status/toast messages, history controls, and phone companion dialog.
- The phone companion web page now opens in the language currently active on Steam Deck.
- Artwork type labels are localized while search source/service names remain unchanged.

## Previous v0.9.0 controller / apply flow

- Phone image cards now use explicit **2-column D-pad navigation**:
  - Left / Right moves within the row.
  - Up / Down moves between rows.
- Removed the per-image Capsule / Wide / Hero / Logo quick-apply buttons.
- Selecting an image now opens the editor, where you choose the artwork type, adjust the crop, and apply.
- History now includes **Applied artwork by type** for Capsule, Wide, Hero, and Logo.
- Each artwork type has its own **Clear applied** action, so custom artwork can be removed independently by type.
- Existing applied history remains available for reapply / saved-history removal.

## Phone companion

- Multi-image phone transfer and saved phone gallery remain enabled.
- Received phone images stay available per game until removed.

## Build

```sh
sh build-release.sh
```

Install directly:

```sh
sh build-release.sh --install
```

## v0.9.0
- Phone image delete action changed to a compact trash icon.
- Delete icon is now fully gamepad-focusable.
- Down from a phone image focuses its delete icon; Up returns to the image.
- Left/Right moves between delete icons in the same row; Down moves to the delete icon in the next row when available.

## v0.11.0 - Phone companion improvements

- Reuses the active phone pairing session when the companion dialog is reopened instead of rotating the token and clearing the receive queue.
- Adds phone heartbeat status so the Deck dialog can show whether a phone is actually connected, the detected device label, and the number of images received in the current session.
- Keeps multi-file phone upload with preview, verified batch send, and per-image removal before transfer.
- Keeps Korean, English, and Japanese text for the new phone workflow.


## v0.12.0
- Phone image grid: pressing Up on the first row now returns focus to the Phone/Web/History tab strip.
- Crop mode D-pad movement is reversed on all four directions.
- Removed clipboard paste transfer from the phone companion.
- Added per-image removal before sending from the phone page.
- Made the phone Send/Clear action bar sticky for easier use with long selections.


## v0.12.1
- Fixed controller Up navigation from the first row of phone-received images back to the Phone/Web/History tabs by accepting Steam direction button codes used by this plugin.
- Moved per-image delete to an overlay button and added delete confirmation dialogs.
- Changed Clear all to an icon-only action with confirmation.
- Before crop/edit mode starts, the control guide now shows only `A Edit`; full controls appear after entering edit mode.

## v0.12.4

- Replaced the custom delete confirmation layout with Decky's native compact `ConfirmModal`.
- Delete confirmations now size to the title/description and Cancel/Delete controls instead of leaving an oversized dialog background.
- Kept the destructive warning styling and existing confirmation behavior.
- Bumped source/plugin/package version to 0.12.4.

## v0.12.3
- Removed the individual phone-image delete icon entirely.
- Phone image cards now expose `A Edit` and `X Delete`; X opens the existing delete confirmation dialog before removal.
- Reworked first-row Up navigation to use Steam's native gamepad navigation tree (`BTakeFocus`) and the card's own document instead of relying only on DOM `focus()`. This is intended to make Up reliably return to the Phone/Web/History tab strip in QAM.
- Bumped source/plugin/package version to 0.12.3.
