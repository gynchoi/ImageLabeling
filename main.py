from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
import json
import csv
from pathlib import Path

app = FastAPI()

DATA_DIR = Path("data")
LABEL_DIR = Path("label")
DATA_DIR.mkdir(exist_ok=True)
LABEL_DIR.mkdir(exist_ok=True)

IMG_EXTS = {".jpg", ".jpeg", ".png", ".gif", ".bmp", ".webp", ".tiff", ".tif"}


def _safe(base: Path, *parts: str) -> Path:
    """Resolve a path and reject anything that escapes the base directory."""
    try:
        resolved = base.joinpath(*parts).resolve()
    except Exception:
        raise HTTPException(400, "Invalid path")
    if not resolved.is_relative_to(base.resolve()):
        raise HTTPException(400, "Invalid path")
    return resolved


def _progress_path(folder: str) -> Path:
    return _safe(LABEL_DIR, folder, ".progress.json")


def _load(folder: str) -> dict:
    p = _progress_path(folder)
    return json.loads(p.read_text("utf-8")) if p.exists() else {"labels": [], "annotations": {}}


def _save(folder: str, data: dict):
    d = _safe(LABEL_DIR, folder)
    d.mkdir(parents=True, exist_ok=True)
    (d / ".progress.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), "utf-8")


@app.get("/api/folders")
def list_folders():
    return sorted(d.name for d in DATA_DIR.iterdir() if d.is_dir()) if DATA_DIR.exists() else []


@app.get("/api/images/{folder}")
def list_images(folder: str):
    fp = _safe(DATA_DIR, folder)
    if not fp.exists():
        raise HTTPException(404, "Folder not found")
    return sorted(f.name for f in fp.iterdir() if f.suffix.lower() in IMG_EXTS)


@app.get("/api/image/{folder}/{filename:path}")
def get_image(folder: str, filename: str):
    ip = _safe(DATA_DIR, folder, filename)
    if not ip.exists():
        raise HTTPException(404, "Image not found")
    return FileResponse(ip)


@app.get("/api/progress/{folder}")
def get_progress(folder: str):
    return _load(folder)


class ProgressBody(BaseModel):
    labels: list[str]
    annotations: dict[str, list[str]]


@app.post("/api/progress/{folder}")
def save_progress(folder: str, body: ProgressBody):
    _save(folder, {"labels": body.labels, "annotations": body.annotations})
    return {"ok": True}


class AnnotationBody(BaseModel):
    filename: str
    labels: list[str]


@app.post("/api/annotation/{folder}")
def save_annotation(folder: str, body: AnnotationBody):
    data = _load(folder)
    data["annotations"][body.filename] = body.labels
    _save(folder, data)
    return {"ok": True}


class ExportBody(BaseModel):
    format: str  # "json" | "csv"


@app.post("/api/export/{folder}")
def export_data(folder: str, body: ExportBody):
    data = _load(folder)
    labeled = {k: v for k, v in data.get("annotations", {}).items() if v}
    out_dir = _safe(LABEL_DIR, folder)
    out_dir.mkdir(parents=True, exist_ok=True)

    if body.format == "json":
        out = out_dir / "labels.json"
        out.write_text(json.dumps(labeled, ensure_ascii=False, indent=2), "utf-8")
    elif body.format == "csv":
        out = out_dir / "labels.csv"
        with open(out, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["filename", "labels"])
            for fname, lbls in labeled.items():
                w.writerow([fname, "|".join(lbls)])
    else:
        raise HTTPException(400, "Invalid format")

    return {"path": str(out)}


app.mount("/static", StaticFiles(directory="static"), name="static")


@app.get("/")
def root():
    return FileResponse("static/index.html")
