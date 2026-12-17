"""In-memory WebSocket registry. Valid for a single Uvicorn worker only."""
import asyncio
import logging

from fastapi import WebSocket

logger = logging.getLogger("papyron.websocket")

SEND_TIMEOUT_SECONDS = 3


class ConnectionManager:
    def __init__(self) -> None:
        self._connections: set[WebSocket] = set()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self._connections.discard(websocket)

    async def broadcast(self, event: str, tracking_id: str) -> None:
        message = {"event": event, "tracking_id": tracking_id}
        # Iterate over a copy: clients may join or leave while we await.
        await asyncio.gather(*(self._send(ws, message) for ws in list(self._connections)))

    async def _send(self, websocket: WebSocket, message: dict) -> None:
        try:
            await asyncio.wait_for(websocket.send_json(message), SEND_TIMEOUT_SECONDS)
        except Exception:
            logger.info("Dropping unreachable WebSocket client")
            self.disconnect(websocket)
            try:
                await asyncio.wait_for(websocket.close(), 1)
            except Exception:
                pass  # The socket is already gone.


manager = ConnectionManager()
