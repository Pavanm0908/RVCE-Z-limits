"""REST and WebSocket routes.

REST handlers are plain `def`, so FastAPI runs their blocking database calls in a
thread pool. Broadcasts are background tasks, queued only after a successful commit.
"""
import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, WebSocket, status
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Shipment, ShipmentHistory
from backend.schemas import (
    HistoryOut,
    ShipmentCreate,
    ShipmentOut,
    ShipmentStatus,
    StatusUpdate,
)
from backend.websocket_manager import manager

router = APIRouter()

TRACKING_ID_ATTEMPTS = 3


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def generate_tracking_id() -> str:
    return f"PPR-{utc_now():%Y%m%d}-{secrets.token_hex(6).upper()}"


def find_shipment(db: Session, tracking_id: str, lock: bool = False) -> Shipment:
    query = select(Shipment).where(Shipment.tracking_id == tracking_id)
    if lock:
        query = query.with_for_update()
    shipment = db.scalar(query)
    if shipment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Shipment not found")
    return shipment


@router.get("/api/health", tags=["health"])
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Database unavailable")
    return {"status": "ok", "service": "PAPYRON", "database": "connected", "timestamp": utc_now()}


@router.post(
    "/api/shipments",
    response_model=ShipmentOut,
    status_code=status.HTTP_201_CREATED,
    tags=["shipments"],
)
def create_shipment(
    payload: ShipmentCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    for attempt in range(TRACKING_ID_ATTEMPTS):
        now = utc_now()
        shipment = Shipment(
            tracking_id=generate_tracking_id(),
            status=ShipmentStatus.CREATED.value,
            created_at=now,
            updated_at=now,
            **payload.model_dump(),
        )
        try:
            with db.begin():
                db.add(shipment)
                db.flush()  # Assigns shipment.id inside the same transaction.
                db.add(
                    ShipmentHistory(
                        shipment_id=shipment.id,
                        status=shipment.status,
                        remarks="Shipment created",
                        created_at=now,
                    )
                )
            break
        except IntegrityError as error:
            # Retry only on a unique violation (tracking ID collision).
            if getattr(error.orig, "sqlstate", None) != "23505" or attempt == TRACKING_ID_ATTEMPTS - 1:
                raise

    background_tasks.add_task(manager.broadcast, "shipment_created", shipment.tracking_id)
    return shipment


@router.get("/api/shipments", response_model=list[ShipmentOut], tags=["shipments"])
def list_shipments(db: Session = Depends(get_db)):
    return db.scalars(select(Shipment).order_by(Shipment.created_at.desc(), Shipment.id.desc())).all()


@router.get("/api/shipments/{tracking_id}", response_model=ShipmentOut, tags=["shipments"])
def get_shipment(tracking_id: str, db: Session = Depends(get_db)):
    return find_shipment(db, tracking_id)


@router.patch("/api/shipments/{tracking_id}/status", response_model=ShipmentOut, tags=["shipments"])
def update_status(
    tracking_id: str,
    payload: StatusUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    with db.begin():
        # The row lock serialises concurrent updates to one shipment.
        shipment = find_shipment(db, tracking_id, lock=True)
        now = utc_now()
        shipment.status = payload.status.value
        shipment.updated_at = now
        db.add(
            ShipmentHistory(
                shipment_id=shipment.id,
                status=payload.status.value,
                remarks=payload.remarks or None,
                created_at=now,
            )
        )

    background_tasks.add_task(manager.broadcast, "shipment_updated", shipment.tracking_id)
    return shipment


@router.get(
    "/api/shipments/{tracking_id}/history",
    response_model=list[HistoryOut],
    tags=["shipments"],
)
def get_history(tracking_id: str, db: Session = Depends(get_db)):
    shipment = find_shipment(db, tracking_id)
    query = (
        select(ShipmentHistory)
        .where(ShipmentHistory.shipment_id == shipment.id)
        .order_by(ShipmentHistory.created_at, ShipmentHistory.id)
    )
    return db.scalars(query).all()


@router.websocket("/ws/shipments")
async def shipments_socket(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        # Clients only listen; incoming messages are read and ignored.
        while (await websocket.receive())["type"] != "websocket.disconnect":
            pass
    finally:
        manager.disconnect(websocket)
