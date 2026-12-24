"""In-memory WebSocket connection manager for local LAN real-time updates.

Supports multiple simultaneous kitchen staff smartphones, admin dashboards,
and customer table sessions. Structured cleanly so a future native Android
kitchen app can connect over local Wi-Fi using `ws://<LAN_IP>:8000/ws/kitchen?token=<JWT>`.
"""

import asyncio
import json
import logging
from typing import Dict, Set

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class ConnectionManager:
    """Manages WebSocket clients across kitchen, admin and customer channels."""

    def __init__(self) -> None:
        self.kitchen_clients: Set[WebSocket] = set()
        self.kitchen_meta: Dict[WebSocket, dict] = {}
        self.admin_clients: Set[WebSocket] = set()
        self.customer_clients: Dict[str, Set[WebSocket]] = {}
        self.table_clients: Dict[int, Set[WebSocket]] = {}
        self._lock = asyncio.Lock()

    async def connect_kitchen(
        self,
        websocket: WebSocket,
        *,
        device_label: str = "kitchen-device",
        user_name: str | None = None,
    ) -> int:
        await websocket.accept()
        async with self._lock:
            self.kitchen_clients.add(websocket)
            self.kitchen_meta[websocket] = {
                "device": device_label[:60],
                "user": user_name,
            }
            count = len(self.kitchen_clients)
        await self._broadcast_kitchen_presence(count)
        return count

    async def disconnect_kitchen(self, websocket: WebSocket) -> int:
        async with self._lock:
            self.kitchen_clients.discard(websocket)
            self.kitchen_meta.pop(websocket, None)
            count = len(self.kitchen_clients)
        await self._broadcast_kitchen_presence(count)
        return count

    async def _broadcast_kitchen_presence(self, count: int) -> None:
        devices = [m.get("device", "device") for m in list(self.kitchen_meta.values())]
        payload = json.dumps(
            {
                "event": "kitchen_presence",
                "data": {"kitchen_connections": count, "devices": devices},
            }
        )
        dead_admin = await self._send_many(self.admin_clients, payload)
        dead_kitchen = await self._send_many(self.kitchen_clients, payload)
        if dead_admin or dead_kitchen:
            async with self._lock:
                self.admin_clients -= dead_admin
                for ws in dead_kitchen:
                    self.kitchen_clients.discard(ws)
                    self.kitchen_meta.pop(ws, None)

    async def connect_admin(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self.admin_clients.add(websocket)
            count = len(self.kitchen_clients)
            devices = [m.get("device", "device") for m in list(self.kitchen_meta.values())]
        # Immediately inform admin laptop how many kitchen phones are currently live
        try:
            await websocket.send_text(
                json.dumps(
                    {
                        "event": "kitchen_presence",
                        "data": {"kitchen_connections": count, "devices": devices},
                    }
                )
            )
        except Exception:
            pass

    async def disconnect_admin(self, websocket: WebSocket) -> None:
        async with self._lock:
            self.admin_clients.discard(websocket)

    async def connect_customer(
        self, websocket: WebSocket, session_token: str, table_number: int | None = None
    ) -> None:
        await websocket.accept()
        async with self._lock:
            self.customer_clients.setdefault(session_token, set()).add(websocket)
            if table_number is not None:
                self.table_clients.setdefault(table_number, set()).add(websocket)

    async def disconnect_customer(
        self, websocket: WebSocket, session_token: str, table_number: int | None = None
    ) -> None:
        async with self._lock:
            if session_token in self.customer_clients:
                self.customer_clients[session_token].discard(websocket)
                if not self.customer_clients[session_token]:
                    del self.customer_clients[session_token]
            if table_number is not None and table_number in self.table_clients:
                self.table_clients[table_number].discard(websocket)
                if not self.table_clients[table_number]:
                    del self.table_clients[table_number]

    async def _send_many(self, sockets: Set[WebSocket], payload: str) -> Set[WebSocket]:
        dead: Set[WebSocket] = set()
        for ws in list(sockets):
            try:
                await ws.send_text(payload)
            except Exception:
                dead.add(ws)
        return dead

    async def broadcast_event(
        self,
        event: str,
        data: dict,
        *,
        kitchen: bool = False,
        admin: bool = False,
        session_token: str | None = None,
        table_number: int | None = None,
    ) -> None:
        """Broadcast a structured JSON event to targeted local WebSocket rooms."""
        message = json.dumps({"event": event, "data": data}, default=str)

        if kitchen:
            dead = await self._send_many(self.kitchen_clients, message)
            if dead:
                async with self._lock:
                    for ws in dead:
                        self.kitchen_clients.discard(ws)
                        self.kitchen_meta.pop(ws, None)

        if admin:
            dead = await self._send_many(self.admin_clients, message)
            if dead:
                async with self._lock:
                    self.admin_clients -= dead

        customer_targets: Set[WebSocket] = set()
        if session_token and session_token in self.customer_clients:
            customer_targets |= self.customer_clients[session_token]
        if table_number is not None and table_number in self.table_clients:
            customer_targets |= self.table_clients[table_number]

        if customer_targets:
            dead = await self._send_many(customer_targets, message)
            if dead:
                async with self._lock:
                    if session_token and session_token in self.customer_clients:
                        remaining = self.customer_clients[session_token] - dead
                        if remaining:
                            self.customer_clients[session_token] = remaining
                        else:
                            self.customer_clients.pop(session_token, None)
                    if table_number is not None and table_number in self.table_clients:
                        remaining = self.table_clients[table_number] - dead
                        if remaining:
                            self.table_clients[table_number] = remaining
                        else:
                            self.table_clients.pop(table_number, None)

    def stats(self) -> dict:
        return {
            "kitchen_connections": len(self.kitchen_clients),
            "kitchen_devices": [
                m.get("device", "device") for m in list(self.kitchen_meta.values())
            ],
            "admin_connections": len(self.admin_clients),
            "customer_sessions": len(self.customer_clients),
        }


ws_manager = ConnectionManager()
