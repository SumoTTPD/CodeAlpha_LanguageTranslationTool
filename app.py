"""Language Translation Tool - Flask web app."""
import os
import threading
import webbrowser

from flask import Flask, Response, jsonify, render_template, request

import translator as t

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024


@app.after_request
def headers(resp):
    resp.headers["X-Content-Type-Options"] = "nosniff"
    if request.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


def _json():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


@app.get("/")
def index():
    return render_template("index.html", language_count=len(t.LANGUAGES))


@app.get("/api/languages")
def languages():
    return jsonify(auto=t.AUTO, max_chars=t.MAX_CHARS,
                   languages=[{"name": n, "speech": t.has_speech(n)} for n in t.language_names()])


@app.post("/api/translate")
def translate():
    d = _json()
    import time
    start = time.time()
    try:
        text, service = t.translate_text(str(d.get("text", "")), str(d.get("source", t.AUTO)),
                                         str(d.get("target", "")))
    except ValueError as e:
        return jsonify(error=str(e), kind="input"), 400
    except t.TranslationFailed as e:
        return jsonify(error="The translation services could not be reached. Try again in a minute "
                             "or use a different network.", kind="service", details=e.details), 502
    return jsonify(translation=text, service=service, google=service == t.GOOGLE,
                   seconds=round(time.time() - start, 1))


@app.post("/api/speak")
def speak():
    d = _json()
    text, lang = str(d.get("text", "")).strip(), str(d.get("language", ""))
    if not text:
        return jsonify(error="Nothing to read aloud.", kind="input"), 400
    try:
        return Response(t.speak(text, lang), mimetype="audio/mpeg")
    except ValueError as e:
        return jsonify(error=str(e), kind="input"), 400
    except Exception as e:  # noqa: BLE001
        return jsonify(error=f"Speech service unavailable ({type(e).__name__}).", kind="service"), 502


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    threading.Timer(1, lambda: webbrowser.open(f"http://127.0.0.1:{port}")).start()
    app.run(host="127.0.0.1", port=port, debug=False)
