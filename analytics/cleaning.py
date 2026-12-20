from dataclasses import dataclass

from distance import haversine_distance
from metrics import validate_points
from models import GPSPoint

MAX_SPEED_M_S = 12.0
MAX_ACCURACY_M = 50.0


@dataclass(frozen=True)
class CleaningResult:
    points: list[GPSPoint]
    dropped_poor_accuracy: int
    dropped_duplicates: int
    dropped_jumps: int


def clean_points(
    points: list[GPSPoint],
    max_speed_m_s: float = MAX_SPEED_M_S,
    max_accuracy_m: float = MAX_ACCURACY_M,
) -> CleaningResult:
    if points:
        validate_points(points)  # rejects out-of-order input

    kept: list[GPSPoint] = []
    poor_accuracy = duplicates = jumps = 0

    for point in points:
        if point.accuracy is not None and point.accuracy > max_accuracy_m:
            poor_accuracy += 1
            continue

        if kept:
            last = kept[-1]
            seconds = (point.timestamp - last.timestamp).total_seconds()
            if seconds <= 0:
                duplicates += 1
                continue
            metres = haversine_distance(
                last.latitude, last.longitude, point.latitude, point.longitude
            )
            if metres / seconds > max_speed_m_s:
                jumps += 1
                continue

        kept.append(point)

    return CleaningResult(
        points=kept,
        dropped_poor_accuracy=poor_accuracy,
        dropped_duplicates=duplicates,
        dropped_jumps=jumps,
    )