from dataclasses import dataclass

from distance import haversine_distance
from models import GPSPoint


@dataclass(frozen=True)
class RunSummary:
    total_distance_m: float
    elapsed_s: float
    # Elapsed time divided by distance. None when no distance was covered.
    average_pace_s_per_km: float | None


def validate_points(points: list[GPSPoint]) -> None:
    """Shared by every function that processes a whole run."""
    if not points:
        raise ValueError("a run needs at least one point")

    for earlier, later in zip(points, points[1:]):
        if later.timestamp < earlier.timestamp:
            raise ValueError("points must be in time order")


def summarize_run(points: list[GPSPoint]) -> RunSummary:
    validate_points(points)

    total_distance_m = 0.0
    for a, b in zip(points, points[1:]):
        total_distance_m += haversine_distance(
            a.latitude, a.longitude, b.latitude, b.longitude
        )

    elapsed_s = (points[-1].timestamp - points[0].timestamp).total_seconds()

    if total_distance_m > 0:
        average_pace_s_per_km = elapsed_s / (total_distance_m / 1000)
    else:
        average_pace_s_per_km = None

    return RunSummary(
        total_distance_m=total_distance_m,
        elapsed_s=elapsed_s,
        average_pace_s_per_km=average_pace_s_per_km,
    )