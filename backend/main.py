"""PAPYRON application entry point."""
import logging

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import OperationalError, SQLAlchemyError

from backend.database import PROJECT_ROOT
from backend.routes import router

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("papyron")

app = FastAPI(
    title="PAPYRON",
    description="Every sheet. Every mile. Intelligent Supply Chain Visibility.",
    version="0.1.0",
)


@app.exception_handler(SQLAlchemyError)
def database_error_handler(request: Request, error: SQLAlchemyError) -> JSONResponse:
    # Log only the error type: full messages can contain connection details.
    logger.error("%s on %s %s: %s", type(error).__name__, request.method, request.url.path,
                 getattr(error, "orig", None).__class__.__name__)
    if isinstance(error, OperationalError):
        return JSONResponse({"detail": "Database unavailable"}, status_code=503)
    return JSONResponse({"detail": "Database error"}, status_code=500)


# API and WebSocket routes must be registered before the catch-all static mount.
app.include_router(router)
app.mount("/", StaticFiles(directory=PROJECT_ROOT / "frontend", html=True), name="frontend")
