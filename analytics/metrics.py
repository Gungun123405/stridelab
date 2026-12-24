from dataclasses import dataclass

from distance import haversine_distance
from models import GPSPoint

# A segment slower than this counts as stopped. It is meant to sit between GPS
# drift on a phone lying still and normal walking speed (about 1.3 m/s).
# It is a first guess to tune on real recordings.
MIN_MOVING_SPEED_M_S = 0.5

# If two readings are further apart than this, we do not know what happened
# in between, so that stretch is not counted as moving.
MAX_GAP_S = 60.0


@dataclass(frozen=True)
class RunSummary:
    total_distance_m: float
    elapsed_s: float
    # Elapsed time divided by distance. None when no distance was covered.
    average_pace_s_per_km: float | None
    # Time spent actually moving, and the pace over that time only.
    moving_time_s: float = 0.0
    moving_pace_s_per_km: float | None = None


def validate_points(points: list[GPSPoint]) -> None:
    """Shared by every function that processes a whole run."""
    if not points:
        raise ValueError("a run needs at least one point")

    for earlier, later in zip(points, points[1:]):
        if later.timestamp < earlier.timestamp:
            raise ValueError("points must be in time order")


def moving_time_s(
    points: list[GPSPoint],
    min_speed_m_s: float = MIN_MOVING_SPEED_M_S,
    max_gap_s: float = MAX_GAP_S,
) -> float:
    """Seconds spent moving: the sum of segments that are fast enough and well covered."""
    validate_points(points)

    total_s = 0.0
    for a, b in zip(points, points[1:]):
        seconds = (b.timestamp - a.timestamp).total_seconds()
        if seconds <= 0 or seconds > max_gap_s:
            continue  # no time passed, or too long a silence to trust

        metres = haversine_distance(
            a.latitude, a.longitude, b.latitude, b.longitude
        )
        if metres / seconds >= min_speed_m_s:
            total_s += seconds

    return total_s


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

    moving_s = moving_time_s(points)
    if moving_s > 0 and total_distance_m > 0:
        moving_pace_s_per_km = moving_s / (total_distance_m / 1000)
    else:
        moving_pace_s_per_km = None

    return RunSummary(
        total_distance_m=total_distance_m,
        elapsed_s=elapsed_s,
        average_pace_s_per_km=average_pace_s_per_km,
        moving_time_s=moving_s,
        moving_pace_s_per_km=moving_pace_s_per_km,
    )