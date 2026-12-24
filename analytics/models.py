import math
from dataclasses import dataclass
from datetime import datetime, timezone


@dataclass(frozen=True)
class GPSPoint:
    latitude: float
    longitude: float
    timestamp: datetime
    elevation: float | None = None
    accuracy: float | None = None
    speed: float | None = None

    def __post_init__(self):
        for name in ("latitude", "longitude", "elevation", "accuracy", "speed"):
            value = getattr(self, name)
            if value is not None and not math.isfinite(value):
                raise ValueError(f"{name} must be a finite number, got {value}")

        if self.latitude < -90 or self.latitude > 90:
            raise ValueError(
                f"latitude must be between -90 and 90, got {self.latitude}"
            )

        if self.longitude < -180 or self.longitude > 180:
            raise ValueError(
                f"longitude must be between -180 and 180, got {self.longitude}"
            )

        if self.timestamp.tzinfo is None or self.timestamp.utcoffset() is None:
            raise ValueError("timestamp must include a time zone")

        if self.accuracy is not None and self.accuracy < 0:
            raise ValueError(f"accuracy must not be negative, got {self.accuracy}")

        if self.speed is not None and self.speed < 0:
            raise ValueError(f"speed must not be negative, got {self.speed}")

        # The class is frozen, so a normal assignment would be refused.
        # object.__setattr__ is safe here: we are normalizing the value during
        # construction, before any other code can see the point.
        object.__setattr__(self, "timestamp", self.timestamp.astimezone(timezone.utc))