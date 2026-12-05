# Helper for Folo lesson videos. The scene Claude writes starts with
#   from manim import *
#   from folo_scene import *
#   class Lesson(LessonScene): ...
# It gives the scene one look (colours, fonts), and records chapters and captions with their
# times so the page can show chapter buttons and subtitles.
import hashlib
import json
import os
import platform
import re
import wave

from manim import *  # noqa: F401,F403

_MAC = platform.system() == "Darwin"
_WIN = platform.system() == "Windows"
SANS = os.environ.get("FOLO_FONT") or ("PingFang SC" if _MAC else "Microsoft YaHei" if _WIN else "Noto Sans CJK SC")
MONO = os.environ.get("FOLO_MONO") or ("Menlo" if _MAC else "Consolas" if _WIN else "DejaVu Sans Mono")

BG = "#0d1117"
INK = "#e6edf3"
DIM = "#8b949e"
ACCENT = "#58c4dd"
WARM = "#f4d345"
GOOD = "#83c167"
BAD = "#fc6255"

config.background_color = BG


def text(s, size=30, color=INK, **kw):
    """Ordinary text (any language)."""
    return Text(str(s), font=SANS, font_size=size, color=color, **kw)


def mono(s, size=30, color=INK, **kw):
    """Code, names and values."""
    return Text(str(s), font=MONO, font_size=size, color=color, **kw)


def boxed(label, color=ACCENT, size=30, pad=0.25, code=True):
    """A label inside a box that always fits it. Returns VGroup(box, label)."""
    t = (mono if code else text)(label, size=size, color=color)
    r = SurroundingRectangle(t, color=color, buff=pad, corner_radius=0.1)
    return VGroup(r, t)


class LessonScene(Scene):
    """Base class for a lesson video: self.chapter(title) starts each part, self.say(text) speaks a line (and subtitles it)."""

    def setup(self):
        self._folo = {"chapters": [], "captions": [], "says": [], "duration": 0}
        self._folo_out = os.environ.get("FOLO_VIDEO_OUT") or ""
        self._folo_voice = os.environ.get("FOLO_VOICE_DIR") or ""   # spoken lines made by the server, one file per line
        self._folo_plan = os.environ.get("FOLO_SAY") == "plan"      # rehearsal: only collect the lines to speak
        self._folo_frames = 0
        self._folo_say_end = 0.0

    def _folo_now(self):
        return round(float(self.renderer.time), 2)

    def _folo_flush(self):
        if not self._folo_out:
            return
        with open(os.path.join(self._folo_out, "meta.json"), "w", encoding="utf-8") as f:
            json.dump(self._folo, f, ensure_ascii=False)

    def _folo_snap(self):
        """Save the frame on screen now, so the author can check the layout (at most 12 per video)."""
        n = len(self._folo["chapters"])
        if self._folo_plan or not self._folo_out or n == 0 or not self.mobjects or self._folo_frames >= 12:
            return
        try:
            self._folo_frames += 1
            self.renderer.update_frame(self)
            self.renderer.camera.get_image().save(os.path.join(self._folo_out, f"frame-{self._folo_frames:02d}-chapter-{n}.png"))
        except Exception:
            pass

    def _folo_end_caption(self):
        caps = self._folo["captions"]
        if caps and caps[-1].get("end") is None:
            caps[-1]["end"] = self._folo_now()

    def chapter(self, title):
        """Start a new chapter. Clear the screen yourself first if the old content should go."""
        self.hold(0.2)
        self._folo_snap()
        self._folo_end_caption()
        self._folo["chapters"].append({"title": str(title), "start": self._folo_now()})
        self._folo_flush()
        if not self._folo_plan:
            print(f"FOLO_CHAPTER {len(self._folo['chapters'])}", flush=True)

    def _folo_audio(self, spoken):
        """The sound file for this line, as (wav path, seconds); (None, None) when there is no voice."""
        if not self._folo_voice or self._folo_plan:
            return None, None
        key = hashlib.sha1(spoken.encode("utf-8")).hexdigest()[:16]
        try:
            wav = os.path.join(self._folo_voice, key + ".wav")
            if not os.path.exists(wav):
                src = next((os.path.join(self._folo_voice, key + e) for e in (".mp3", ".aiff", ".m4a") if os.path.exists(os.path.join(self._folo_voice, key + e))), None)
                if not src:
                    return None, None
                from manim.scene.scene_file_writer import convert_audio
                convert_audio(src, wav, "pcm_s16le")
            with wave.open(wav) as w:
                d = w.getnframes() / float(w.getframerate())
            return (wav, d) if d > 0.05 else (None, None)
        except Exception:
            return None, None

    def say(self, spoken, show=None):
        """Speak one line of narration and show it as the subtitle. `show` is the subtitle when it should differ
        from what is spoken (say "b 等于 a", show "b = a"). Returns the seconds the line takes. The line starts
        now and plays while the next animations run; call self.hold() to wait until it has been said. A new
        say() (or chapter) always waits for the previous line to finish first, so lines never overlap."""
        self.hold(0.25)
        spoken = " ".join(str(spoken).split())
        if not spoken:
            return 0.0
        self.caption(spoken if show is None else show)
        wav, d = self._folo_audio(spoken)
        if wav:
            self.add_sound(wav)
        else:   # no voice: leave the time it takes to read the subtitle
            cjk = len(re.findall(r"[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]", spoken))
            words = len(re.findall(r"[A-Za-z0-9]+", spoken))
            d = max(1.5, cjk * 0.24 + words * 0.36)
        now = float(self.renderer.time)
        self._folo["says"].append({"text": spoken, "start": round(now, 2), "seconds": round(d, 2), "voiced": bool(wav)})
        self._folo_say_end = now + d
        self._folo_flush()
        return d

    def hold(self, extra=0.3):
        """Wait until the line being spoken is finished (plus a short pause)."""
        left = self._folo_say_end - float(self.renderer.time)
        if left > 0:
            self.wait(left + extra)
            self._folo_say_end = 0.0

    def caption(self, s):
        """Subtitle shown by the player from now until the next caption() (or the next chapter). Pass "" to clear."""
        self._folo_end_caption()
        if str(s).strip():
            self._folo["captions"].append({"start": self._folo_now(), "end": None, "text": str(s).strip()})
        self._folo_flush()

    def clear_all(self, run_time=0.6):
        """Fade out everything on screen."""
        self._folo_snap()
        if self.mobjects:
            self.play(*[FadeOut(m) for m in self.mobjects], run_time=run_time)

    def tear_down(self):
        try:
            self.hold(0.5)
        except Exception:
            pass
        self._folo_snap()
        self._folo_end_caption()
        self._folo["duration"] = self._folo_now()
        self._folo_flush()
        super().tear_down()
