import os
import re
import shutil
import time
import uuid
from urllib.parse import quote

import yt_dlp
from flask import Flask, jsonify, request, send_file, send_from_directory

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DOWNLOAD_DIR = os.path.join(BASE_DIR, "downloads")
os.makedirs(DOWNLOAD_DIR, exist_ok=True)

app = Flask(__name__)

ID_RE = re.compile(
    r"(?:youtu\.be/|youtube\.com/(?:watch\?(?:[^#]*&)?v=|shorts/|embed/|live/))"
    r"([0-9A-Za-z_-]{11})(?![0-9A-Za-z_-])"
)


def extract_video_id(url: str):
    m = ID_RE.search(url.strip())
    return m.group(1) if m else None


def cleanup_old_files(max_age_sec: int = 3600):
    """Удаляем файлы старше часа, чтобы папка не разрасталась."""
    now = time.time()
    for name in os.listdir(DOWNLOAD_DIR):
        path = os.path.join(DOWNLOAD_DIR, name)
        if os.path.isfile(path) and now - os.path.getmtime(path) > max_age_sec:
            try:
                os.remove(path)
            except OSError:
                pass


@app.get("/")
def index():
    return send_from_directory(BASE_DIR, "index.html")


@app.post("/api/convert")
def convert():
    data = request.get_json(silent=True) or {}
    url = (data.get("url") or "").strip()
    quality = str(data.get("quality") or "192")
    if quality not in {"128", "192", "256", "320"}:
        quality = "192"

    video_id = extract_video_id(url)
    if not video_id:
        return jsonify(error="Не удалось распознать ссылку на YouTube-видео."), 400

    if shutil.which("ffmpeg") is None:
        return jsonify(error="FFmpeg не найден. Установите его и добавьте в PATH."), 500

    cleanup_old_files()

    # Нормализуем ссылку: отбрасываем ?list=…, ?t=… и т.п. — берём только видео
    canonical = f"https://www.youtube.com/watch?v={video_id}"
    outtmpl = os.path.join(DOWNLOAD_DIR, f"{video_id}_{uuid.uuid4().hex[:8]}.%(ext)s")

    ydl_opts = {
        "format": "bestaudio/best",
        "outtmpl": outtmpl,
        "noplaylist": True,          # даже если в ссылке есть ?list= — только одно видео
        "quiet": True,
        "no_warnings": True,
        "socket_timeout": 30,
        "retries": 3,
        # "cookiefile": "cookies.txt",  # раскомментируйте при ошибке "Sign in to confirm you're not a bot"
        "postprocessors": [{
            "key": "FFmpegExtractAudio",
            "preferredcodec": "mp3",
            "preferredquality": quality,
        }],
    }

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(canonical, download=True)
            mp3_path = os.path.splitext(ydl.prepare_filename(info))[0] + ".mp3"
    except yt_dlp.utils.DownloadError as e:
        return jsonify(error=f"YouTube / yt-dlp: {e}"), 502
    except Exception as e:
        return jsonify(error=f"Внутренняя ошибка: {e}"), 500

    if not os.path.exists(mp3_path):
        return jsonify(error="Конвертация не удалась — проверьте, что FFmpeg установлен."), 500

    title = info.get("title") or video_id
    safe_title = re.sub(r'[\\/:*?"<>|]+', "_", title).strip() or video_id

    resp = send_file(
        mp3_path,
        as_attachment=True,
        download_name=f"{safe_title}.mp3",
        mimetype="audio/mpeg",
    )
    resp.headers["X-Title"] = quote(title)  # название для страницы (в т.ч. кириллица)
    return resp


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)