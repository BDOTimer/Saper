#!/usr/bin/env python3
"""YouTube → MP3 (Tkinter GUI)"""
from __future__ import annotations

import queue
import re
import shutil
import subprocess
import sys
import threading
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

VIDEO_ID_RE = re.compile(
    r"(?:youtube\.com/(?:watch\?v=|embed/|shorts/)|youtu\.be/)"
    r"([A-Za-z0-9_-]{11})"
)
QUALITIES = [128, 192, 256, 320]


def extract_video_id(url: str) -> str | None:
    m = VIDEO_ID_RE.search(url or "")
    return m.group(1) if m else None


class App(tk.Tk):
    def __init__(self) -> None:
        super().__init__()
        self.title("YouTube → MP3")
        self.geometry("560x340")
        self.resizable(False, False)

        self.msg_q: queue.Queue = queue.Queue()
        self.proc: subprocess.Popen | None = None

        self._build_ui()
        self.after(100, self._poll_queue)

        if not shutil.which("ffmpeg"):
            messagebox.showwarning(
                "ffmpeg не найден",
                "ffmpeg не найден в PATH.\n"
                "Установи:\n"
                "  macOS:   brew install ffmpeg\n"
                "  Linux:   sudo apt install ffmpeg\n"
                "  Windows: winget install Gyan.FFmpeg",
            )

    def _build_ui(self) -> None:
        pad = {"padx": 14, "pady": (0, 10)}

        ttk.Label(self, text="Ссылка YouTube:").pack(anchor="w", padx=14, pady=(14, 4))
        self.url_var = tk.StringVar()
        ttk.Entry(self, textvariable=self.url_var).pack(fill="x", padx=14)

        ttk.Label(self, text="Качество MP3:").pack(anchor="w", padx=14, pady=(10, 4))
        self.q_var = tk.IntVar(value=192)
        qrow = ttk.Frame(self)
        qrow.pack(anchor="w", padx=14)
        for q in QUALITIES:
            ttk.Radiobutton(qrow, text=f"{q} kbps", variable=self.q_var,
                            value=q).pack(side="left", padx=(0, 12))

        ttk.Label(self, text="Папка сохранения:").pack(anchor="w", padx=14, pady=(10, 4))
        frow = ttk.Frame(self)
        frow.pack(fill="x", padx=14)
        self.folder_var = tk.StringVar()
        ttk.Entry(frow, textvariable=self.folder_var).pack(side="left", fill="x", expand=True)
        ttk.Button(frow, text="Выбрать…", command=self._pick_folder).pack(side="left", padx=(8, 0))

        self.btn = ttk.Button(self, text="Скачать MP3", command=self._start)
        self.btn.pack(pady=(18, 6), padx=14, fill="x")

        self.progress = ttk.Progressbar(self, maximum=100)
        self.progress.pack(fill="x", padx=14)

        self.status = ttk.Label(self, text="", foreground="#666")
        self.status.pack(anchor="w", padx=14, pady=(6, 14))

    def _pick_folder(self) -> None:
        folder = filedialog.askdirectory(title="Куда сохранить MP3?")
        if folder:
            self.folder_var.set(folder)

    def _start(self) -> None:
        url = self.url_var.get().strip()
        folder = self.folder_var.get().strip()
        quality = self.q_var.get()

        if not extract_video_id(url):
            messagebox.showerror("Ошибка", "Некорректная ссылка YouTube")
            return
        if not folder:
            messagebox.showerror("Ошибка", "Выбери папку")
            return
        if not shutil.which("ffmpeg"):
            messagebox.showerror("Ошибка", "ffmpeg не найден в PATH")
            return

        self.btn.config(state="disabled")
        self.progress["value"] = 0
        self.status.config(text="Запуск…")

        threading.Thread(
            target=self._run_ytdlp,
            args=(url, quality, folder),
            daemon=True,
        ).start()

    def _run_ytdlp(self, url: str, quality: int, folder: str) -> None:
        out = Path(folder).expanduser()
        out.mkdir(parents=True, exist_ok=True)

        cmd = [
            sys.executable, "-m", "yt_dlp",
            "-x", "--audio-format", "mp3",
            "--audio-quality", f"{quality}K",
            "--embed-metadata",
            "--embed-thumbnail",
            "--no-playlist",
            "--newline",
            "--progress",
            "--progress-template",
            "download:%(progress._percent_str)s",
            "-o", str(out / "%(title)s.%(ext)s"),
            url,
        ]

        try:
            self.proc = subprocess.Popen(
                cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, bufsize=1, encoding="utf-8", errors="replace",
            )
        except Exception as e:
            self.msg_q.put(("error", f"Не удалось запустить yt-dlp: {e}"))
            return

        last_line = ""
        for line in self.proc.stdout:  # type: ignore[union-attr]
            print(line, end="")
            line = line.strip()
            if not line:
                continue
            last_line = line

            if "%" in line and line.replace("%", "").replace(".", "").isdigit():
                try:
                    pct = float(line.rstrip("%"))
                    self.msg_q.put(("progress", min(80.0, pct * 0.8),
                                    f"Скачивание: {pct:.0f}%"))
                except ValueError:
                    pass
            elif "[ExtractAudio]" in line:
                self.msg_q.put(("progress", 85.0, "Конвертация в MP3…"))
            elif "[EmbedThumbnail]" in line or "[Metadata]" in line:
                self.msg_q.put(("progress", 92.0, "Метаданные…"))

        self.proc.wait()
        if self.proc.returncode != 0:
            self.msg_q.put(("error", f"yt-dlp завершился с кодом {self.proc.returncode}"))
        else:
            self.msg_q.put(("done", 100.0, "Готово!"))

    def _poll_queue(self) -> None:
        try:
            while True:
                kind, *rest = self.msg_q.get_nowait()
                if kind == "progress":
                    pct, msg = rest
                    self.progress["value"] = pct
                    self.status.config(text=msg)
                elif kind == "done":
                    pct, msg = rest
                    self.progress["value"] = pct
                    self.status.config(text=msg, foreground="#2a7")
                    self.btn.config(state="normal")
                elif kind == "error":
                    (msg,) = rest
                    self.status.config(text=msg, foreground="#c33")
                    self.btn.config(state="normal")
        except queue.Empty:
            pass
        self.after(100, self._poll_queue)


if __name__ == "__main__":
    App().mainloop()