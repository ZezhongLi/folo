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

# The finished film's sound is mastered to the same targets as Folo's walkthrough video: -16 LUFS (podcasts
# and online video), peaks under -1.5 dBTP, AAC at 192 kb/s and 48 kHz. Text-to-speech voices come out at very
# different levels (some near -26 LUFS, which sounds faint and dull). A single loudnorm pass falls short of the
# target on these voices and lets peaks through, so: measure, raise, limit, measure again and make up the rest.
_LUFS = -16.0
_CEILING = 0.75   # limiter ceiling, about -2.5 dBFS, so the peaks stay under -1.5 dBTP after AAC encoding


def _audio_graph(stream, filters):
    """An ffmpeg filter graph (in Manim's own PyAV, so no ffmpeg command is needed) fed by one audio stream."""
    from av.filter import Graph

    g = Graph()
    chain = [g.add_abuffer(template=stream)] + [g.add(name, arg) for name, arg in filters] + [g.add("abuffersink")]
    for a, b in zip(chain, chain[1:]):
        a.link_to(b)
    g.configure()
    return g


def _pull(g):
    """The frames the graph has ready."""
    import av

    while True:
        try:
            yield g.pull()
        except (av.error.BlockingIOError, av.error.EOFError):
            return


def _filter_audio(src, dst, filters=()):
    """Run the first audio stream of src through filters into dst (64-bit float mono WAV at 48 kHz), or only
    measure it when dst is None. Returns the integrated loudness (LUFS) of the result, or None."""
    import av

    loud = None
    chain = [*filters, ("aresample", "48000"), ("aformat", "sample_fmts=dbl:channel_layouts=mono:sample_rates=48000"), ("ebur128", "metadata=1")]
    with av.open(src) as inp:
        out = av.open(dst, "w", format="wav") if dst else None
        try:
            ost = out.add_stream("pcm_f64le", rate=48000, layout="mono") if out else None
            g = _audio_graph(inp.streams.audio[0], chain)
            for f in [*inp.decode(audio=0), None]:
                g.push(f)
                for o in _pull(g):
                    if "lavfi.r128.I" in o.metadata:
                        loud = float(o.metadata["lavfi.r128.I"])
                    if ost:
                        o.pts = None
                        for p in ost.encode(o):
                            out.mux(p)
            if ost:
                for p in ost.encode():
                    out.mux(p)
        finally:
            if out:
                out.close()
    return loud


def _loudness(path):
    """Integrated loudness (LUFS) of the first audio stream in path, or None."""
    return _filter_audio(path, None)


def _master_audio(movie):
    """Master the sound of a finished film in place (see _LUFS); the picture is copied as it is."""
    from fractions import Fraction

    import av

    raw, level, tmp = movie + ".raw.wav", movie + ".level.wav", movie + ".master.mp4"
    try:
        loud = _filter_audio(movie, raw)
        if loud is None or not -70 < loud < 0:
            return
        gain = _LUFS - loud
        for _ in range(3):
            gain = max(-12.0, min(30.0, gain))
            got = _filter_audio(raw, level, [("volume", f"{gain:.2f}dB"), ("alimiter", f"limit={_CEILING}:level=disabled")])
            if got is None or abs(_LUFS - got) < 0.3:
                break
            gain += _LUFS - got
        with av.open(movie) as vin, av.open(level) as ain, av.open(tmp, "w") as out:
            vs = vin.streams.video[0]
            vout = out.add_stream_from_template(vs)
            aout = out.add_stream("aac", rate=48000, layout="mono")
            aout.bit_rate = 192_000
            g, n = _audio_graph(ain.streams.audio[0], [("aformat", "sample_fmts=fltp:channel_layouts=mono:sample_rates=48000"), ("asetnsamples", "n=1024:p=0")]), 0
            for packet in vin.demux(vs):
                if packet.dts is not None:
                    packet.stream = vout
                    out.mux(packet)
            for f in [*ain.decode(audio=0), None]:
                g.push(f)
                for o in _pull(g):
                    o.pts, o.time_base = n, Fraction(1, 48000)
                    n += o.samples
                    for p in aout.encode(o):
                        out.mux(p)
            for p in aout.encode():
                out.mux(p)
        os.replace(tmp, movie)
    finally:
        for f in (raw, level, tmp):
            if os.path.exists(f):
                os.remove(f)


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


# Layout grid: the safe area (x from -6.3 to 6.3, y from -2.7 to 3.5) is cut into 6 columns A-F (left to right)
# and 6 rows 1-6 (top to bottom). Placing things in named cells instead of at guessed coordinates keeps a
# layout even and clear of the subtitle strip (Code2Video, 2025: a 6x6 grid gave the best-looking videos).
GRID_LEFT, GRID_RIGHT, GRID_TOP, GRID_BOTTOM = -6.3, 6.3, 3.5, -2.7
_COLS, _ROWS = "ABCDEF", 6


def _cell(name):
    """(left, right, top, bottom) of a cell such as "B2"."""
    s = str(name).strip().upper()
    if len(s) != 2 or s[0] not in _COLS or not s[1].isdigit() or not 1 <= int(s[1]) <= _ROWS:
        raise ValueError(f'grid cell {name!r}: use a column A-F and a row 1-6, like "B2"')
    w, h = (GRID_RIGHT - GRID_LEFT) / len(_COLS), (GRID_TOP - GRID_BOTTOM) / _ROWS
    c, r = _COLS.index(s[0]), int(s[1]) - 1
    return GRID_LEFT + c * w, GRID_LEFT + (c + 1) * w, GRID_TOP - r * h, GRID_TOP - (r + 1) * h


def _area(a, b):
    (l1, r1, t1, b1), (l2, r2, t2, b2) = _cell(a), _cell(b)
    return min(l1, l2), max(r1, r2), max(t1, t2), min(b1, b2)


def cell(name):
    """The centre point of a cell, e.g. arrow end points or obj.move_to(cell("C4"))."""
    l, r, t, b = _cell(name)
    return np.array([(l + r) / 2, (t + b) / 2, 0.0])


def place(obj, name):
    """Centre obj in one cell ("B2"). Returns obj. For a single small thing: a label, a node, a short line."""
    return obj.move_to(cell(name))


def fit(obj, a, b=None, buff=0.1):
    """Centre obj in the block of cells from a to b ("A1", "C3"), shrinking it (never growing it) so it fits
    inside with buff to spare. Returns obj. For groups, code blocks and diagrams."""
    l, r, t, bt = _area(a, b or a)
    w, h = r - l - 2 * buff, t - bt - 2 * buff
    if obj.width > w or obj.height > h:
        obj.scale(min(w / max(obj.width, 1e-6), h / max(obj.height, 1e-6)))
    return obj.move_to([(l + r) / 2, (t + bt) / 2, 0])


# Layout check: after every animation, the texts on screen must not touch each other, leave the frame or sit in
# the bottom strip where the player shows subtitles. The author only sees a few frames (and a background run sees
# none), so the geometry is checked here and every problem is reported with the texts it involves.
_TEXT_TYPES = tuple(t for t in (globals().get(n) for n in ("Text", "MarkupText", "Paragraph", "SingleStringMathTex")) if isinstance(t, type))
_SUBTITLE_TOP = -2.7   # the bottom strip (y below this) belongs to the subtitles
_SLACK = 0.05          # glyph boxes may touch by this much (units) before it counts


def _folo_label(t):
    s = getattr(t, "original_text", None) or getattr(t, "text", None) or getattr(t, "tex_string", None) or type(t).__name__
    s = " ".join(str(s).split())
    return f'"{s[:40]}…"' if len(s) > 40 else f'"{s}"'


def _folo_visible(t):
    try:
        return t.width > 1e-3 and any(m.get_fill_opacity() > 0.05 or m.get_stroke_opacity() > 0.05 for m in t.family_members_with_points())
    except Exception:
        return False


class LessonScene(Scene):
    """Base class for a lesson video: self.chapter(title) starts each part, self.say(text) speaks a line (and subtitles it)."""

    def setup(self):
        self._folo = {"chapters": [], "captions": [], "says": [], "duration": 0, "layout": []}
        self._folo_layout_seen = set()
        self._folo_out = os.environ.get("FOLO_VIDEO_OUT") or ""
        self._folo_voice = os.environ.get("FOLO_VOICE_DIR") or ""   # spoken lines made by the server, one file per line
        self._folo_plan = os.environ.get("FOLO_SAY") == "plan"      # rehearsal: only collect the lines to speak
        self._folo_frames = 0
        self._folo_say_end = 0.0

    def render(self, *args, **kwargs):
        rerun = super().render(*args, **kwargs)
        if getattr(self, "_folo_voice", "") and not self._folo_plan and any(x["voiced"] for x in self._folo["says"]):
            try:
                _master_audio(str(self.renderer.file_writer.movie_file_path))
            except Exception:   # keep the film with its sound as Manim made it
                pass
        return rerun

    def play(self, *args, **kwargs):
        super().play(*args, **kwargs)
        self._folo_check_layout()

    def _folo_texts(self):
        found = []

        def walk(m):
            if isinstance(m, _TEXT_TYPES):
                found.append(m)
                return
            for s in m.submobjects:
                walk(s)

        for m in self.mobjects:
            walk(m)
        return [t for t in found if _folo_visible(t)]

    def _folo_layout_problem(self, key, message):
        if key in self._folo_layout_seen or len(self._folo["layout"]) >= 8:
            return
        self._folo_layout_seen.add(key)
        n = len(self._folo["chapters"])
        where = f'chapter {n} "{self._folo["chapters"][-1]["title"]}"' if n else "before the first chapter"
        self._folo["layout"].append(f"{where}: {message}")
        self._folo_flush()

    def _folo_check_layout(self):
        """Record texts that overlap, leave the frame or sit in the subtitle strip (see _TEXT_TYPES above)."""
        if self._folo_plan or not self._folo_out:
            return
        try:
            texts = self._folo_texts()
            w, h = config.frame_width / 2, config.frame_height / 2
            box = [(t, t.get_left()[0], t.get_right()[0], t.get_bottom()[1], t.get_top()[1]) for t in texts]
            for t, l, r, b, top in box:
                if l < -w - _SLACK or r > w + _SLACK or top > h + _SLACK:
                    self._folo_layout_problem(("off", _folo_label(t)), f"text {_folo_label(t)} runs off the screen")
                elif b < _SUBTITLE_TOP - _SLACK:
                    self._folo_layout_problem(("strip", _folo_label(t)), f"text {_folo_label(t)} reaches into the bottom strip (y below {_SUBTITLE_TOP}) where subtitles go")
            for i, (t1, l1, r1, b1, top1) in enumerate(box):
                for t2, l2, r2, b2, top2 in box[i + 1:]:
                    if min(r1, r2) - max(l1, l2) > _SLACK and min(top1, top2) - max(b1, b2) > _SLACK:
                        a, c = sorted((_folo_label(t1), _folo_label(t2)))
                        self._folo_layout_problem(("overlap", a, c), f"text {a} overlaps text {c}")
        except Exception:   # the check must never break a render
            pass

    def _folo_now(self):
        return round(float(self.renderer.time), 2)

    def _folo_flush(self):
        if not self._folo_out:
            return
        with open(os.path.join(self._folo_out, "meta.json"), "w", encoding="utf-8") as f:
            json.dump(self._folo, f, ensure_ascii=False)

    def _folo_snap(self):
        """Save the frame on screen now, so the author can check the layout (at most 12 per video)."""
        self._folo_check_layout()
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
