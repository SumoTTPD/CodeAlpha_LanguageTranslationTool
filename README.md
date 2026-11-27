# CodeAlpha Language Translation Tool

A website that translates text between 133 languages, reads the result aloud, and copies it with one click.
Built for the CodeAlpha AI internship (Task 1).

## Features
- 133 languages with auto-detect, searchable language picker and swap button
- Text-to-speech (listen to the translation) and copy to clipboard
- Recent translations history (saved in your browser)
- Light and dark mode, works on phones
- Uses Google Translate and switches to MyMemory automatically if Google is busy

## How to run
```
pip install -r requirements.txt
python app.py
```
Then open http://127.0.0.1:5000 (it opens by itself). An internet connection is required.
On Windows with the Python launcher: `py -V:3.13 -m pip install -r requirements.txt` then `py -V:3.13 app.py`.

## Files
- `app.py` - Flask server and API routes
- `translator.py` - translation, backup service and text-to-speech
- `templates/index.html`, `static/style.css`, `static/app.js` - the web page
- `requirements.txt` - Python packages
