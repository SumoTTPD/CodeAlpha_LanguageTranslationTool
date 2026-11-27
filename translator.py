"""Translation engine: Google Translate first, MyMemory as an automatic backup."""
import difflib
import io
import re

import requests
from deep_translator import GoogleTranslator
from deep_translator.constants import GOOGLE_LANGUAGES_TO_CODES
from gtts import gTTS
from gtts.lang import tts_langs

MAX_CHARS = 5000
AUTO = "Auto-detect"
GOOGLE = "Google Translate"
BACKUP = "MyMemory"
COMMON = ["English", "Bengali", "Hindi", "Arabic", "Spanish", "French",
          "German", "Chinese (Simplified)", "Japanese", "Korean", "Russian",
          "Portuguese", "Urdu", "Turkish", "Italian"]

LANGUAGES = {name.title(): code for name, code in GOOGLE_LANGUAGES_TO_CODES.items()}
_FIX = {"iw": "he", "jw": "jv"}  # old Google codes -> standard codes
_SPEECH = tts_langs()


class TranslationFailed(Exception):
    def __init__(self, details):
        super().__init__("All translation services failed")
        self.details = details


def language_names():
    first = [n for n in COMMON if n in LANGUAGES]
    rest = sorted(n for n in LANGUAGES if n not in first)
    return first + rest


def _code(name):
    return LANGUAGES[name]


def _google(text, source, target):
    src = "auto" if source == AUTO else _code(source)
    return GoogleTranslator(source=src, target=_code(target)).translate(text)


def split_for_backup(text, limit=400):
    parts = re.split(r"(?<=[.!?।。])\s+", text)
    chunks, cur = [], ""
    for p in parts:
        while len(p) > limit:
            if cur:
                chunks.append(cur); cur = ""
            chunks.append(p[:limit]); p = p[limit:]
        if len(cur) + len(p) + 1 > limit and cur:
            chunks.append(cur); cur = p
        else:
            cur = (cur + " " + p).strip()
    if cur:
        chunks.append(cur)
    return chunks


def _same(a, b):
    return difflib.SequenceMatcher(None, a.strip().lower(), b.strip().lower()).ratio()


def _best_match(chunk, data):
    """MyMemory can return an unrelated sentence from its shared memory.
    Only accept a result whose original text is (nearly) the text we sent."""
    good = []
    for m in data.get("matches", []) or []:
        tr, seg = m.get("translation", ""), m.get("segment", "")
        if tr and seg and _same(chunk, seg) >= 0.85 and "MYMEMORY WARNING" not in tr:
            try:
                score = float(m.get("match", 0))
            except (TypeError, ValueError):
                score = 0
            good.append((score, tr))
    return max(good)[1] if good else ""


def _google_alt(text, source, target):
    """Second Google route (different address, so it may work when the first is limited)."""
    src = "auto" if source == AUTO else _FIX.get(_code(source), _code(source))
    tgt = _FIX.get(_code(target), _code(target))
    out = []
    for chunk in split_for_backup(text, 1500):
        r = requests.get("https://translate.googleapis.com/translate_a/single",
                         params={"client": "gtx", "sl": src, "tl": tgt, "dt": "t", "q": chunk}, timeout=15)
        if r.status_code == 429:
            raise RuntimeError("rate limited (HTTP 429)")
        r.raise_for_status()
        out.append("".join(p[0] for p in r.json()[0] if p and p[0]))
    return " ".join(out)


def _mymemory(text, source, target):
    src = "Autodetect" if source == AUTO else _FIX.get(_code(source), _code(source))
    tgt = _FIX.get(_code(target), _code(target))
    out = []
    for chunk in split_for_backup(text):
        r = requests.get("https://api.mymemory.translated.net/get",
                         params={"q": chunk, "langpair": f"{src}|{tgt}"}, timeout=15)
        if r.status_code == 429:
            raise RuntimeError("MyMemory is rate limiting this network (HTTP 429)")
        r.raise_for_status()
        data = r.json()
        t = data.get("responseData", {}).get("translatedText", "")
        if "MYMEMORY WARNING" in (t or ""):
            raise RuntimeError("MyMemory daily limit reached")
        t = _best_match(chunk, data)
        if not t:
            raise RuntimeError("MyMemory had no reliable translation for this text")
        out.append(t)
    return " ".join(out)


def translate_text(text, source, target):
    """Return (translation, service_name)."""
    text = (text or "").strip()
    if not text:
        raise ValueError("Please type some text to translate.")
    if len(text) > MAX_CHARS:
        raise ValueError(f"Text is too long. The limit is {MAX_CHARS} characters.")
    if target not in LANGUAGES or (source != AUTO and source not in LANGUAGES):
        raise ValueError("Unknown language selected.")
    details = []
    for name, fn in ((GOOGLE, _google), (GOOGLE, _google_alt), (BACKUP, _mymemory)):
        try:
            result = fn(text, source, target)
            if result:
                return result, name
            details.append(f"{name}: empty result")
        except Exception as e:  # noqa: BLE001
            details.append(f"{name}: {type(e).__name__}: {e}")
    raise TranslationFailed(details)


def tts_code(name):
    code = _FIX.get(LANGUAGES.get(name, ""), LANGUAGES.get(name, ""))
    if code in _SPEECH:
        return code
    if code.split("-")[0] in _SPEECH:
        return code.split("-")[0]
    return None


def has_speech(name):
    return tts_code(name) is not None


def speak(text, name):
    code = tts_code(name)
    if not code:
        raise ValueError(f"Speech is not available for {name}.")
    buf = io.BytesIO()
    gTTS(text=text[:1000], lang=code).write_to_fp(buf)
    return buf.getvalue()
