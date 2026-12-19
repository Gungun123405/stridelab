from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class GPSPoint:
    latitude: float
    longitude: float
    timestamp: datetime
    elevation: float | None = None
    accuracy: float | None = None

    def __post_init__(self):
        if self.latitude < -90 or self.latitude > 90:
            raise ValueError(
                f"latitude must be between -90 and 90, got {self.latitude}"
            )

        if self.longitude < -180 or self.longitude > 180:
            raise ValueError(
                f"longitude must be between -180 and 180, got {self.longitude}"
            )