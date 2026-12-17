
from pathlib import Path
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

app = FastAPI(
    title="PAPYRON",
    description="Intelligent Supply Chain Visibility",
    version="1.0.0"
)

BASE_DIR = Path(__file__).resolve().parent.parent


@app.get("/api/health")
def health():
    return {
        "project": "PAPYRON",
        "status": "running"
    }


app.mount(
    "/",
    StaticFiles(
        directory=str(BASE_DIR / "frontend"),
        html=True
    ),
    name="frontend"
)
