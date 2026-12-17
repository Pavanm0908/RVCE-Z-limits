"""Request and response validation."""
from datetime import datetime
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ShipmentStatus(str, Enum):
    CREATED = "Created"
    DISPATCHED = "Dispatched"
    IN_TRANSIT = "In Transit"
    OUT_FOR_DELIVERY = "Out for Delivery"
    DELAYED = "Delayed"
    DELIVERED = "Delivered"


class RequestModel(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    @field_validator("*")
    @classmethod
    def reject_null_bytes(cls, value):
        # PostgreSQL text columns cannot store NUL characters.
        if isinstance(value, str) and "\x00" in value:
            raise ValueError("must not contain null characters")
        return value


class ShipmentCreate(RequestModel):
    product: str = Field(min_length=1, max_length=100, examples=["A4 Paper"])
    quantity: int = Field(strict=True, gt=0, le=2_147_483_647, examples=[500])
    origin: str = Field(min_length=1, max_length=100, examples=["Bengaluru"])
    destination: str = Field(min_length=1, max_length=100, examples=["Mysuru"])


class StatusUpdate(RequestModel):
    status: ShipmentStatus = Field(examples=["In Transit"])
    remarks: str | None = Field(default=None, max_length=500, examples=["Shipment departed warehouse"])


class ShipmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tracking_id: str
    product: str
    quantity: int
    origin: str
    destination: str
    status: str
    created_at: datetime
    updated_at: datetime


class HistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    shipment_id: int
    status: str
    remarks: str | None
    created_at: datetime
