import asyncio
import html
import json
import re
import secrets
import socket
import time
import urllib.parse

import decky


MAX_BODY_BYTES = 64 * 1024 * 1024
DEFAULT_PORT = 57321
MAX_PHONE_ITEMS = 80
MAX_BATCH_ITEMS = 12

PHONE_TRANSLATIONS = {
    "en": {
        "page_title": "Artwork Finder Phone",
        "title": "Artwork Finder",
        "connected": "Deck connected",
        "connected_live": "Live connection",
        "remove": "Remove",
        "intro": "Same Wi-Fi companion for sending artwork to Steam Deck.",
        "no_title": "No game title supplied",
        "web_search": "Web Search",
        "step1": "Find and save artwork on your phone.",
        "step2": "Select several images below and send them with one tap.",
        "step3": "On Steam Deck, open Phone and choose the image you want to apply.",
        "send_images": "Send images",
        "choose_files_cta": "Choose images from gallery",
        "choose_files_sub": "PNG, JPG, WebP · up to {max} images",
        "send_desc": "Select up to {max} images. They are prepared together and sent as one verified batch, so the Deck can confirm every selected image was accepted.",
        "none_selected": "No images selected.",
        "clear": "Clear",
        "tip": "Recommended: each image under 8 MB. Total selection under about 24 MB. The Deck confirms the accepted image count before the phone reports success.",
        "send_failed": "Send failed",
        "could_not_read": "Could not read",
        "file": "file",
        "image": "image",
        "selected": "selected",
        "max": "max",
        "choose_first": "Choose image files first.",
        "select_up_to": "Select up to {max} images.",
        "selection_too_large": "Selection is too large. Keep the total under about 24 MB.",
        "image_label": "Image",
        "preparing": "Preparing",
        "larger_than": "is larger than 12 MB.",
        "sending_batch": "Sending {count} image(s) as one batch…",
        "deck_accepted_error": "Deck accepted {accepted}/{total} images.",
        "accepted_success": "{accepted}/{total} images accepted by Steam Deck. Open the Phone tab on Deck to review them.",
        "transfer_complete": "Transfer complete · {accepted}/{total} accepted ✓",
    },
    "ko": {
        "page_title": "아트워크 찾기 - 휴대폰",
        "title": "아트워크 찾기",
        "connected": "Deck 연결됨",
        "connected_live": "실시간 연결",
        "remove": "제거",
        "intro": "같은 Wi-Fi에서 휴대폰 이미지를 Steam Deck으로 전송합니다.",
        "no_title": "게임 제목 없음",
        "web_search": "웹 검색",
        "step1": "휴대폰에서 아트워크를 찾아 원하는 이미지를 저장합니다.",
        "step2": "아래에서 여러 이미지를 선택한 뒤 한 번에 전송합니다.",
        "step3": "Steam Deck의 휴대폰 탭에서 적용할 이미지를 선택합니다.",
        "send_images": "이미지 보내기",
        "choose_files_cta": "갤러리에서 이미지 선택",
        "choose_files_sub": "PNG, JPG, WebP · 최대 {max}개 선택",
        "send_desc": "최대 {max}개의 이미지를 선택할 수 있습니다. 선택한 이미지는 한 번의 검증된 배치로 전송되며 Deck에서 전체 수신 여부를 확인합니다.",
        "none_selected": "선택한 이미지가 없습니다.",
        "clear": "초기화",
        "tip": "권장: 이미지당 8MB 이하, 전체 약 24MB 이하. 휴대폰에는 Deck이 수신한 이미지 수를 확인한 뒤 성공으로 표시됩니다.",
        "send_failed": "전송 실패",
        "could_not_read": "파일을 읽을 수 없음:",
        "file": "파일",
        "image": "이미지",
        "selected": "개 선택",
        "max": "최대",
        "choose_first": "먼저 이미지 파일을 선택하세요.",
        "select_up_to": "최대 {max}개의 이미지를 선택하세요.",
        "selection_too_large": "선택 용량이 너무 큽니다. 전체를 약 24MB 이하로 줄이세요.",
        "image_label": "이미지",
        "preparing": "준비 중",
        "larger_than": "파일이 12MB보다 큽니다.",
        "sending_batch": "이미지 {count}개를 한 번에 전송 중…",
        "deck_accepted_error": "Deck이 {total}개 중 {accepted}개만 수신했습니다.",
        "accepted_success": "{total}개 중 {accepted}개를 Steam Deck이 수신했습니다. Deck의 휴대폰 탭에서 확인하세요.",
        "transfer_complete": "전송 완료 · {accepted}/{total} 수신 ✓",
    },
    "ja": {
        "page_title": "アートワーク検索 - スマホ",
        "title": "アートワーク検索",
        "connected": "Deck接続済み",
        "connected_live": "リアルタイム接続",
        "remove": "削除",
        "intro": "同じWi-Fiからスマホ画像をSteam Deckへ送信します。",
        "no_title": "ゲームタイトルなし",
        "web_search": "Web検索",
        "step1": "スマホでアートワークを探し、使いたい画像を保存します。",
        "step2": "下で複数画像を選び、一度に送信します。",
        "step3": "Steam Deckのスマホタブで適用する画像を選びます。",
        "send_images": "画像を送信",
        "choose_files_cta": "ギャラリーから画像を選択",
        "choose_files_sub": "PNG, JPG, WebP · 最大{max}枚",
        "send_desc": "最大{max}枚の画像を選択できます。1つの検証済みバッチとして送信し、Deckが全画像の受信を確認します。",
        "none_selected": "画像が選択されていません。",
        "clear": "クリア",
        "tip": "推奨: 1枚8MB以下、合計約24MB以下。Deckが受信枚数を確認してから成功と表示します。",
        "send_failed": "送信失敗",
        "could_not_read": "読み込めません:",
        "file": "ファイル",
        "image": "画像",
        "selected": "枚選択",
        "max": "最大",
        "choose_first": "先に画像ファイルを選択してください。",
        "select_up_to": "最大{max}枚の画像を選択してください。",
        "selection_too_large": "選択容量が大きすぎます。合計を約24MB以下にしてください。",
        "image_label": "画像",
        "preparing": "準備中",
        "larger_than": "は12MBを超えています。",
        "sending_batch": "{count}枚の画像を一括送信中…",
        "deck_accepted_error": "Deckは{total}枚中{accepted}枚を受信しました。",
        "accepted_success": "{total}枚中{accepted}枚をSteam Deckが受信しました。Deckのスマホタブで確認してください。",
        "transfer_complete": "転送完了 · {accepted}/{total} 受信 ✓",
    },
}


class Plugin:
    async def _main(self):
        self.loop = asyncio.get_running_loop()
        self.phone_server = None
        self.phone_port = None
        self.phone_token = None
        self.phone_pair_code = None
        self.phone_query = ""
        self.phone_language = "en"
        self.phone_inbox = []
        self.phone_next_id = 1
        self.phone_last_seen = 0.0
        self.phone_device = ""
        self.phone_received_total = 0
        decky.logger.info("NonSteam Artwork Finder v0.13.2 loaded")

    async def _unload(self):
        await self._stop_phone_server()
        decky.logger.info("NonSteam Artwork Finder unloaded")

    async def _stop_phone_server(self):
        server = getattr(self, "phone_server", None)
        if server is not None:
            try:
                server.close()
                await asyncio.wait_for(server.wait_closed(), timeout=3.0)
            except Exception:
                pass
        self.phone_server = None
        self.phone_port = None

    def _local_ip(self):
        # Try multiple targets so offline / local-only Wi-Fi routers still resolve LAN IP.
        for target in (("8.8.8.8", 80), ("192.168.1.1", 80), ("10.0.0.1", 80), ("172.16.0.1", 80)):
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            try:
                sock.connect(target)
                ip = sock.getsockname()[0]
                if ip and not ip.startswith("127.") and not ip.startswith("169.254."):
                    return ip
            except Exception:
                pass
            finally:
                sock.close()

        try:
            for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
                ip = info[4][0]
                if ip and not ip.startswith("127.") and not ip.startswith("169.254."):
                    return ip
        except Exception:
            pass
        return "127.0.0.1"

    async def _ensure_phone_server(self):
        if self.phone_server is not None:
            return

        last_error = None
        for port in range(DEFAULT_PORT, DEFAULT_PORT + 20):
            try:
                self.phone_server = await asyncio.start_server(
                    self._handle_phone_client,
                    host="0.0.0.0",
                    port=port,
                    reuse_address=True,
                )
                self.phone_port = port
                decky.logger.info(f"Phone companion listening on 0.0.0.0:{port}")
                return
            except OSError as exc:
                last_error = exc

        raise RuntimeError(f"Could not start phone companion server: {last_error}")

    async def start_phone_companion(self, query: str = "", language: str = "en"):
        await self._ensure_phone_server()
        self.phone_query = (query or "").strip()
        self.phone_language = language if language in PHONE_TRANSLATIONS else "en"
        self.phone_inbox = []
        self.phone_next_id = 1
        self.phone_last_seen = 0.0
        self.phone_device = ""
        self.phone_received_total = 0
        self.phone_token = secrets.token_urlsafe(12)
        self.phone_pair_code = f"{secrets.randbelow(10000):04d}"
        ip = self._local_ip()
        url = f"http://{ip}:{self.phone_port}/?token={urllib.parse.quote(self.phone_token)}"
        return {
            "url": url,
            "ip": ip,
            "port": self.phone_port,
            "pair_code": self.phone_pair_code,
            "query": self.phone_query,
        }

    async def stop_phone_companion(self):
        await self._stop_phone_server()
        return True

    async def get_phone_status(self):
        age = max(0.0, time.monotonic() - float(getattr(self, "phone_last_seen", 0.0) or 0.0))
        return {
            "connected": bool(self.phone_token and self.phone_last_seen and age < 12.0),
            "device": self.phone_device or "",
            "last_seen_seconds": round(age, 1) if self.phone_last_seen else None,
            "received_total": int(getattr(self, "phone_received_total", 0) or 0),
        }

    def _mark_phone_seen(self, headers):
        self.phone_last_seen = time.monotonic()
        ua = str((headers or {}).get("user-agent", ""))
        device = "Phone browser"
        if "iPhone" in ua:
            device = "iPhone"
        elif "iPad" in ua:
            device = "iPad"
        elif "Android" in ua:
            match = re.search(r"Android[^;)]*;\s*([^;)]+?)(?:\s+Build[/;]|;|\))", ua)
            model = match.group(1).strip() if match else "Android"
            device = model if model and model != "K" else "Android phone"
        self.phone_device = device[:80]

    async def get_phone_inbox(self, after_id: int = 0):
        try:
            after = int(after_id or 0)
        except Exception:
            after = 0
        # Return only one full image payload per Decky RPC call. Large base64 images can
        # overwhelm the frontend bridge when several are serialized in one response.
        pending = [item for item in self.phone_inbox if item["id"] > after]
        return pending[:1]

    def _authorized(self, parsed):
        params = urllib.parse.parse_qs(parsed.query)
        token = params.get("token", [""])[0]
        return bool(self.phone_token and secrets.compare_digest(token, self.phone_token))

    async def _send_http(self, writer, status, body, content_type="text/html; charset=utf-8"):
        if isinstance(body, str):
            body = body.encode("utf-8")
        reason = {
            200: "OK",
            201: "Created",
            204: "No Content",
            400: "Bad Request",
            403: "Forbidden",
            404: "Not Found",
            413: "Payload Too Large",
            500: "Internal Server Error",
        }.get(status, "OK")
        headers = [
            f"HTTP/1.1 {status} {reason}",
            f"Content-Type: {content_type}",
            f"Content-Length: {len(body)}",
            "Cache-Control: no-store",
            "Connection: close",
            "X-Content-Type-Options: nosniff",
            "Referrer-Policy: no-referrer",
            "",
            "",
        ]
        writer.write("\r\n".join(headers).encode("ascii") + body)
        try:
            await writer.drain()
        except Exception:
            pass
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass

    def _build_phone_entry(self, payload):
        kind = str(payload.get("kind", "")).strip()
        entry = {
            "kind": kind,
            "name": str(payload.get("name", "Phone image"))[:160],
        }

        if kind == "url":
            url = str(payload.get("url", "")).strip()
            if not (url.startswith("http://") or url.startswith("https://")):
                return None, "Use an http/https image URL"
            entry["url"] = url
            return entry, None

        if kind == "data_url":
            data_url = str(payload.get("data_url", ""))
            if not data_url.startswith("data:image/"):
                return None, "Uploaded file is not an image"
            if len(data_url) > MAX_BODY_BYTES:
                return None, "Image payload too large"
            entry["data_url"] = data_url
            return entry, None

        return None, "Unknown payload type"

    def _store_phone_entries(self, entries):
        created = []
        for entry in entries:
            stored = dict(entry)
            stored["id"] = self.phone_next_id
            self.phone_next_id += 1
            self.phone_inbox.append(stored)
            self.phone_received_total += 1
            created.append(stored["id"])
        self.phone_inbox = self.phone_inbox[-MAX_PHONE_ITEMS:]
        return created

    def _phone_page(self):
        query = html.escape(self.phone_query or "")
        query_js = json.dumps(self.phone_query or "")
        token_js = json.dumps(self.phone_token or "")
        max_batch_js = json.dumps(MAX_BATCH_ITEMS)
        lang = self.phone_language if self.phone_language in PHONE_TRANSLATIONS else "en"
        text = PHONE_TRANSLATIONS[lang]
        text_js = json.dumps(text, ensure_ascii=False)
        return f"""<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
<title>{html.escape(text["page_title"])}</title>
<style>
:root {{
  color-scheme: dark;
  font-family: system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
  --bg: #0c1117;
  --card: #161f29;
  --card-border: #263545;
  --accent: #1a9fff;
  --accent-strong: #3db2ff;
  --green: #4ade80;
  --text: #f0f5fa;
  --muted: #9eb0c2;
}}
* {{ box-sizing: border-box; }}
body {{
  margin: 0;
  background: radial-gradient(circle at top right, rgba(26,159,255,.12), transparent 45%), var(--bg);
  color: var(--text);
  min-height: 100dvh;
}}
main {{ max-width: 720px; margin: 0 auto; padding: 16px 14px 42px; }}
.card {{
  background: linear-gradient(180deg, rgba(255,255,255,.03), rgba(255,255,255,.01)), var(--card);
  border: 1px solid var(--card-border);
  border-radius: 18px;
  padding: 18px;
  margin-bottom: 14px;
  box-shadow: 0 12px 30px rgba(0,0,0,.28);
}}
.topline {{ display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }}
h1 {{ font-size: 22px; margin: 0; letter-spacing: -.3px; }}
h2 {{ font-size: 17px; margin: 0 0 6px; }}
.muted {{ color: var(--muted); font-size: 13px; line-height: 1.5; }}
.connected {{
  display: inline-flex; align-items: center; gap: 7px;
  padding: 6px 11px; border-radius: 999px;
  background: rgba(34,197,94,.14); border: 1px solid rgba(74,222,128,.35);
  color: #bbf7d0; font-size: 12px; font-weight: 700; white-space: nowrap;
}}
.dot {{
  width: 8px; height: 8px; border-radius: 50%;
  background: var(--green);
  box-shadow: 0 0 0 3px rgba(74,222,128,.2);
  animation: pulse 2s infinite;
}}
@keyframes pulse {{
  0%, 100% {{ opacity: 1; }}
  50% {{ opacity: .55; }}
}}
.query {{
  margin-top: 12px; padding: 12px 14px; border-radius: 12px;
  background: #0e161f; border: 1px solid #2c3e52;
  font-size: 15px; font-weight: 700; word-break: break-word;
}}
.links {{ display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }}
button, .button {{
  appearance: none; border: 0; border-radius: 12px;
  background: linear-gradient(180deg, var(--accent-strong), var(--accent));
  color: #fff; padding: 13px 14px; font-size: 15px; font-weight: 700;
  text-align: center; text-decoration: none; display: block; cursor: pointer;
  transition: transform .12s ease, opacity .12s ease;
}}
button:active, .button:active {{ transform: scale(.98); }}
button.secondary, .button.secondary {{ background: #22303e; border: 1px solid #35495e; }}
button.ghost {{ background: #141d26; border: 1px solid #2e4052; color: #d6e2ee; }}
button:disabled {{ opacity: .42; cursor: default; transform: none; }}
.upload-zone {{
  margin-top: 12px; border: 1.5px dashed #4a6580; border-radius: 16px;
  background: rgba(15,23,32,.85); padding: 18px 14px; text-align: center;
}}
.file-picker-label {{
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 5px; padding: 16px 12px; border-radius: 12px;
  background: rgba(26,159,255,.12); border: 1px solid rgba(26,159,255,.35);
  color: #e2f2ff; font-weight: 700; font-size: 15px; cursor: pointer;
}}
.file-picker-sub {{ font-size: 12px; font-weight: 500; color: var(--muted); }}
.upload-zone input[type=file] {{ display: none; }}
.filemeta {{ font-size: 13px; color: #c4d3e0; margin-top: 10px; line-height: 1.45; }}
.preview-grid {{ display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }}
.preview-item {{ position: relative; background: #0d141c; border: 1px solid #2c3e50; border-radius: 12px; overflow: hidden; }}
.preview-remove {{
  position: absolute; top: 6px; right: 6px; width: 28px; height: 28px; padding: 0;
  border-radius: 999px; background: rgba(10,14,19,.86); border: 1px solid rgba(255,255,255,.22);
  font-size: 17px; line-height: 1; z-index: 2;
}}
.preview-size {{
  position: absolute; bottom: 32px; left: 6px; padding: 2px 6px; border-radius: 6px;
  background: rgba(10,14,19,.82); font-size: 10px; font-weight: 600; color: #dbe7f3;
}}
.preview-thumb {{ width: 100%; aspect-ratio: 1 / 1; background: #090e13; overflow: hidden; }}
.preview-thumb img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
.preview-name {{ padding: 6px 8px; font-size: 11px; color: #dce6ef; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left; }}
.actions {{
  position: sticky; bottom: max(10px, env(safe-area-inset-bottom)); z-index: 5;
  display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px;
  margin-top: 14px; padding: 8px; border-radius: 14px;
  background: rgba(22,31,41,.94); border: 1px solid #32475c; backdrop-filter: blur(10px);
}}
.progress-track {{ display: none; height: 6px; border-radius: 999px; background: rgba(255,255,255,.08); overflow: hidden; margin-top: 10px; }}
.progress-fill {{ height: 100%; width: 0%; background: linear-gradient(90deg, var(--accent), var(--green)); transition: width .18s ease; }}
.status {{ min-height: 22px; padding-top: 8px; font-size: 13px; color: #9fd0ff; line-height: 1.45; }}
.success {{ display: none; margin-top: 10px; padding: 11px 12px; border-radius: 12px; background: rgba(34,197,94,.14); border: 1px solid rgba(74,222,128,.35); color: #ccfbe0; font-size: 13px; line-height: 1.45; }}
.tip {{ margin-top: 10px; padding: 10px 12px; border-radius: 12px; background: #101821; border: 1px solid #263647; color: #bfd0df; font-size: 12px; line-height: 1.5; }}
.steps {{ display: grid; gap: 8px; margin-top: 14px; }}
.step {{ display: grid; grid-template-columns: 26px minmax(0, 1fr); gap: 9px; align-items: start; font-size: 13px; color: #d4dee8; line-height: 1.45; }}
.num {{ width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; border-radius: 999px; background: rgba(26,159,255,.14); border: 1px solid rgba(26,159,255,.35); color: #8ed2ff; font-weight: 700; font-size: 12px; }}
@media (max-width: 520px) {{
  .preview-grid {{ grid-template-columns: repeat(2, minmax(0, 1fr)); }}
  .actions {{ grid-template-columns: 1fr; }}
}}
</style>
</head>
<body>
<main>
  <div class="card">
    <div class="topline">
      <h1>{html.escape(text["title"])}</h1>
      <div class="connected"><span class="dot"></span>{html.escape(text["connected"])}</div>
    </div>
    <div class="muted" style="margin-top:6px;">{html.escape(text["intro"])}</div>
    <div class="query">{query or html.escape(text["no_title"])}</div>
    <div class="links">
      <a id="google" class="button secondary" target="_blank" rel="noreferrer">Google Images</a>
      <a id="web" class="button secondary" target="_blank" rel="noreferrer">{html.escape(text["web_search"])}</a>
    </div>
    <div class="steps">
      <div class="step"><div class="num">1</div><div>{html.escape(text["step1"])}</div></div>
      <div class="step"><div class="num">2</div><div>{html.escape(text["step2"])}</div></div>
      <div class="step"><div class="num">3</div><div>{html.escape(text["step3"])}</div></div>
    </div>
  </div>

  <div class="card">
    <h2>{html.escape(text["send_images"])}</h2>
    <div class="muted">{html.escape(text["send_desc"].format(max=MAX_BATCH_ITEMS))}</div>
    <div class="upload-zone">
      <label class="file-picker-label" for="fileInput">
        <span>{html.escape(text["choose_files_cta"])}</span>
        <span class="file-picker-sub">{html.escape(text["choose_files_sub"].format(max=MAX_BATCH_ITEMS))}</span>
      </label>
      <input id="fileInput" type="file" accept="image/*" multiple />
      <div id="fileInfo" class="filemeta">{html.escape(text["none_selected"])}</div>
      <div id="previewGrid" class="preview-grid" hidden></div>
    </div>
    <div class="actions">
      <button id="sendFiles" disabled>{html.escape(text["send_images"])}</button>
      <button id="clearFiles" class="ghost" disabled>{html.escape(text["clear"])}</button>
    </div>
    <div id="progressTrack" class="progress-track"><div id="progressFill" class="progress-fill"></div></div>
    <div id="fileStatus" class="status"></div>
    <div id="successBox" class="success"></div>
    <div class="tip">{html.escape(text["tip"])}</div>
  </div>
</main>
<script>
const query = {query_js};
const token = {token_js};
const maxBatch = {max_batch_js};
const i18n = {text_js};
const fmt = (value, vars = {{}}) => Object.entries(vars).reduce((out, [key, val]) => out.split(`{{${{key}}}}`).join(String(val)), value);
const enc = encodeURIComponent(query);
const fileInput = document.getElementById('fileInput');
const fileInfo = document.getElementById('fileInfo');
const previewGrid = document.getElementById('previewGrid');
const sendFiles = document.getElementById('sendFiles');
const clearFiles = document.getElementById('clearFiles');
const progressTrack = document.getElementById('progressTrack');
const progressFill = document.getElementById('progressFill');
const fileStatus = document.getElementById('fileStatus');
const successBox = document.getElementById('successBox');
let previewUrls = [];
let selectedFiles = [];

document.getElementById('google').href = 'https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(query ? (query + ' game') : 'game artwork');
document.getElementById('web').href = 'https://www.google.com/search?q=' + enc;

function formatBytes(bytes) {{
  if (!bytes || bytes < 1024) return (bytes || 0) + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}}

function setProgress(pct) {{
  if (pct == null) {{
    progressTrack.style.display = 'none';
    progressFill.style.width = '0%';
    return;
  }}
  progressTrack.style.display = 'block';
  progressFill.style.width = Math.max(0, Math.min(100, pct)) + '%';
}}

async function sendJson(path, payload) {{
  const res = await fetch(path + '?token=' + encodeURIComponent(token), {{
    method: 'POST',
    headers: {{ 'Content-Type': 'application/json' }},
    body: JSON.stringify(payload),
  }});
  const data = await res.json().catch(() => ({{}}));
  if (!res.ok) throw new Error(data.error || i18n.send_failed);
  return data;
}}

function readImageAsDataUrl(file) {{
  return new Promise((resolve, reject) => {{
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(i18n.could_not_read + ' ' + (file.name || i18n.file)));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  }});
}}

function escapeHtml(text) {{
  return String(text || '').replace(/[&<>"']/g, (ch) => ({{ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }})[ch] || ch);
}}

function revokePreviews() {{
  previewUrls.forEach((url) => {{ try {{ URL.revokeObjectURL(url); }} catch {{}} }});
  previewUrls = [];
}}

function resetSelection() {{
  revokePreviews();
  fileInput.value = '';
  selectedFiles = [];
  fileInfo.textContent = i18n.none_selected;
  previewGrid.innerHTML = '';
  previewGrid.hidden = true;
  sendFiles.disabled = true;
  clearFiles.disabled = true;
}}

function updateFileInfo() {{
  revokePreviews();
  successBox.style.display = 'none';
  const files = selectedFiles;
  if (!files.length) {{
    resetSelection();
    return;
  }}

  const totalBytes = files.reduce((sum, file) => sum + (file.size || 0), 0);
  const totalMB = (totalBytes / (1024 * 1024)).toFixed(2);
  const tooMany = files.length > maxBatch;
  fileInfo.textContent = `${{files.length}} ${{i18n.selected}} · ${{totalMB}} MB${{tooMany ? ` · ${{i18n.max}} ${{maxBatch}}` : ''}}`;
  sendFiles.disabled = tooMany;
  clearFiles.disabled = false;

  previewGrid.innerHTML = files.slice(0, maxBatch).map((file, index) => {{
    const url = URL.createObjectURL(file);
    previewUrls.push(url);
    return `<div class="preview-item"><button class="preview-remove" type="button" data-remove-index="${{index}}" aria-label="${{escapeHtml(i18n.remove)}}">×</button><div class="preview-thumb"><img src="${{url}}" alt="" /></div><div class="preview-size">${{escapeHtml(formatBytes(file.size))}}</div><div class="preview-name">${{escapeHtml(file.name || i18n.image)}}</div></div>`;
  }}).join('');
  previewGrid.hidden = false;
}}

fileInput.addEventListener('change', () => {{
  const incoming = Array.from(fileInput.files || []);
  if (!incoming.length) return;
  selectedFiles = [...selectedFiles, ...incoming].slice(0, maxBatch + 1);
  fileInput.value = '';
  updateFileInfo();
}});

previewGrid.addEventListener('click', (event) => {{
  const button = event.target && event.target.closest ? event.target.closest('[data-remove-index]') : null;
  if (!button) return;
  const index = Number(button.getAttribute('data-remove-index'));
  if (!Number.isInteger(index) || index < 0 || index >= selectedFiles.length) return;
  selectedFiles = selectedFiles.filter((_, i) => i !== index);
  fileInput.value = '';
  fileStatus.textContent = '';
  updateFileInfo();
}});

async function heartbeat() {{
  try {{
    await fetch('/heartbeat?token=' + encodeURIComponent(token), {{ method: 'POST', cache: 'no-store' }});
  }} catch {{}}
}}
heartbeat();
setInterval(heartbeat, 4000);

clearFiles.addEventListener('click', () => {{
  fileStatus.textContent = '';
  successBox.style.display = 'none';
  setProgress(null);
  resetSelection();
}});

sendFiles.addEventListener('click', async () => {{
  const files = selectedFiles;
  if (!files.length) {{ fileStatus.textContent = i18n.choose_first; return; }}
  if (files.length > maxBatch) {{ fileStatus.textContent = fmt(i18n.select_up_to, {{ max: maxBatch }}); return; }}

  const totalBytes = files.reduce((sum, file) => sum + (file.size || 0), 0);
  if (totalBytes > 24 * 1024 * 1024) {{
    fileStatus.textContent = i18n.selection_too_large;
    return;
  }}

  sendFiles.disabled = true;
  clearFiles.disabled = true;
  successBox.style.display = 'none';
  setProgress(8);

  try {{
    const items = [];
    for (let i = 0; i < files.length; i += 1) {{
      const file = files[i];
      const label = file.name || `${{i18n.image_label}} ${{i + 1}}`;
      fileStatus.textContent = `${{i18n.preparing}} ${{i + 1}}/${{files.length}} · ${{label}}`;
      setProgress(Math.round(((i + 1) / (files.length + 1)) * 75));
      if ((file.size || 0) > 12 * 1024 * 1024) throw new Error(label + ' ' + i18n.larger_than);
      const dataUrl = await readImageAsDataUrl(file);
      items.push({{ kind:'data_url', data_url:dataUrl, name:label }});
    }}

    fileStatus.textContent = fmt(i18n.sending_batch, {{ count: items.length }});
    setProgress(85);
    const res = await sendJson('/submit_many', {{ items }});
    const accepted = Number(res.count || 0);
    const ids = Array.isArray(res.ids) ? res.ids : [];

    if (accepted !== items.length || ids.length !== items.length) {{
      throw new Error(fmt(i18n.deck_accepted_error, {{ accepted, total: items.length }}));
    }}

    setProgress(100);
    successBox.textContent = fmt(i18n.accepted_success, {{ accepted, total: items.length }});
    successBox.style.display = 'block';
    fileStatus.textContent = fmt(i18n.transfer_complete, {{ accepted, total: items.length }});
    resetSelection();
  }} catch (e) {{
    setProgress(null);
    fileStatus.textContent = e && e.message ? e.message : String(e);
    sendFiles.disabled = false;
    clearFiles.disabled = false;
  }}
}});
</script>
</body>
</html>"""

    async def _read_json_body(self, reader, headers):
        try:
            length = int(headers.get("content-length", "0"))
        except ValueError:
            length = 0
        if length <= 0:
            raise ValueError("Empty body")
        if length > MAX_BODY_BYTES:
            raise OverflowError("Image payload too large")

        body = await asyncio.wait_for(reader.readexactly(length), timeout=30)
        try:
            return json.loads(body.decode("utf-8"))
        except Exception as exc:
            raise ValueError("Invalid JSON") from exc

    async def _handle_phone_client(self, reader, writer):
        try:
            raw_head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=5)
            if len(raw_head) > 65536:
                await self._send_http(writer, 400, "Header too large")
                return

            head = raw_head.decode("iso-8859-1", errors="replace")
            lines = head.split("\r\n")
            request_line = lines[0].split(" ")
            if len(request_line) < 2:
                await self._send_http(writer, 400, "Bad request")
                return

            method = request_line[0].upper()
            target = request_line[1]
            parsed = urllib.parse.urlsplit(target)
            headers = {}
            for line in lines[1:]:
                if ":" in line:
                    key, value = line.split(":", 1)
                    headers[key.strip().lower()] = value.strip()

            if parsed.path == "/health":
                await self._send_http(writer, 200, json.dumps({"ok": True}), "application/json; charset=utf-8")
                return

            if not self._authorized(parsed):
                await self._send_http(writer, 403, "Pairing link expired or invalid")
                return

            self._mark_phone_seen(headers)

            if method == "POST" and parsed.path == "/heartbeat":
                await self._send_http(writer, 200, json.dumps({"ok": True}), "application/json; charset=utf-8")
                return

            if method == "GET" and parsed.path == "/":
                await self._send_http(writer, 200, self._phone_page())
                return

            if method == "POST" and parsed.path in ("/submit", "/submit_many"):
                try:
                    payload = await self._read_json_body(reader, headers)
                except OverflowError as exc:
                    await self._send_http(writer, 413, json.dumps({"error": str(exc)}), "application/json; charset=utf-8")
                    return
                except ValueError as exc:
                    await self._send_http(writer, 400, json.dumps({"error": str(exc)}), "application/json; charset=utf-8")
                    return

                if parsed.path == "/submit":
                    entry, error = self._build_phone_entry(payload if isinstance(payload, dict) else {})
                    if error:
                        await self._send_http(writer, 400, json.dumps({"error": error}), "application/json; charset=utf-8")
                        return
                    created_ids = self._store_phone_entries([entry])
                    await self._send_http(writer, 201, json.dumps({"ok": True, "id": created_ids[0], "count": 1}), "application/json; charset=utf-8")
                    return

                items = payload.get("items") if isinstance(payload, dict) else None
                if not isinstance(items, list) or not items:
                    await self._send_http(writer, 400, json.dumps({"error": "No images supplied"}), "application/json; charset=utf-8")
                    return
                if len(items) > MAX_BATCH_ITEMS:
                    await self._send_http(writer, 400, json.dumps({"error": f"Send up to {MAX_BATCH_ITEMS} images at once"}), "application/json; charset=utf-8")
                    return

                entries = []
                for raw in items:
                    if not isinstance(raw, dict):
                        await self._send_http(writer, 400, json.dumps({"error": "Invalid image item"}), "application/json; charset=utf-8")
                        return
                    entry, error = self._build_phone_entry(raw)
                    if error:
                        await self._send_http(writer, 400, json.dumps({"error": error}), "application/json; charset=utf-8")
                        return
                    entries.append(entry)

                created_ids = self._store_phone_entries(entries)
                await self._send_http(
                    writer,
                    201,
                    json.dumps({"ok": True, "ids": created_ids, "count": len(created_ids)}),
                    "application/json; charset=utf-8",
                )
                return

            await self._send_http(writer, 404, "Not found")
        except asyncio.IncompleteReadError:
            try:
                writer.close()
            except Exception:
                pass
        except Exception as exc:
            decky.logger.error(f"Phone companion request failed: {exc}")
            try:
                await self._send_http(writer, 500, "Internal server error")
            except Exception:
                pass
