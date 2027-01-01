Drop photos of people (.jpg, .png, .webp) into this folder!

Option 1 (Instant — no server needed):
  Double-click index.html in the main folder, click "Add Photos", and
  drag-and-drop (or browse / paste) your photos directly in the browser.

Option 2 (Auto-load folder):
  Run `powershell -ExecutionPolicy Bypass -File serve.ps1` (or `python serve.py`),
  then open http://localhost:8000 — any images in this `photos/` folder are
  automatically imported as playable characters using their filename as the name
  (e.g. `anna.jpg` becomes "Anna").
