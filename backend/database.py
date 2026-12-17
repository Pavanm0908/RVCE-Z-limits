"""Database engine and session management."""
import os
from collections.abc import Iterator
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(PROJECT_ROOT / ".env")

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL is not set. Add it to the .env file in the project root.")

# Force the Psycopg 3 driver, whichever PostgreSQL scheme .env uses.
url = make_url(DATABASE_URL.replace("postgres://", "postgresql://", 1)).set(
    drivername="postgresql+psycopg"
)

engine = create_engine(
    url,
    pool_size=5,
    max_overflow=5,
    pool_timeout=10,
    pool_pre_ping=True,
    pool_recycle=300,
    # prepare_threshold=None keeps Psycopg compatible with Supabase's transaction pooler.
    connect_args={"connect_timeout": 10, "prepare_threshold": None},
)

SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Iterator[Session]:
    """Yield one session per request. Closing it rolls back anything uncommitted."""
    with SessionLocal() as session:
        yield session
