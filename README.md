# Image Labeling

A minimal WebUI for local image classification labeling.

![screenshot](./asset/image.png)

## Stack

- **Backend** FastAPI
- **Frontend** Vanilla HTML / CSS / JS

## Getting Started

### Install Environments

```bash
uv venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
uv pip install fastapi "uvicorn[standard]" aiofiles
```

### Run WebUI

```bash
uvicorn main:app --port 8000 # → http://localhost:8000
```

## Usage

1. Place an image folder inside `data/` (e.g. `data/my-dataset/`)
2. Select the folder from the dropdown
3. Create labels via **Manage Labels**
4. Click label buttons to assign labels to each image (multi-label supported)
5. Click **Export** to save results

Keyboard shortcuts: `←` `→` to navigate, `1`–`9` to toggle labels

## Output

Results are saved to `label/{folder-name}/`. Unlabeled images are excluded.

**JSON**
```json
{
  "img001.jpg": ["cat", "dog"],
  "img002.jpg": ["cat"]
}
```

**CSV**
```
filename,labels
img001.jpg,cat|dog
img002.jpg,cat
```

Progress is auto-saved to `label/{folder-name}/.progress.json` as you label.
