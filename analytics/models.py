from dataclasses import dataclass
from datetime import datetime

@dataclass(frozen=True)
class GPSPoint:
    latitude: float
    longitude: float
    timestamp: datetime
    elevation: float | None = None
    accuracy: float | None = None