from dataclasses import dataclass

from distance import haversine_distance
from metrics import validate_points
from models import GPSPoint

SPLIT_LENGTH_M = 1000.0
# Absorbs floating-point error when a point lands exactly on a kilometre mark
EPSILON_M = 1e-6


@dataclass(frozen=True)
class Split:
    number: int
    distance_m: float
    duration_s: float
    pace_s_per_km: float | None
    is_partial: bool


def _pace(distance_m: float, duration_s: float) -> float | None:
    if distance_m <= 0:
        return None
    return duration_s / (distance_m / 1000)


def compute_splits(points: list[GPSPoint]) -> list[Split]:
    validate_points(points)

    splits: list[Split] = []
    cumulative_m = 0.0   # distance covered up to the start of the current segment
    cumulative_s = 0.0   # time elapsed up to the start of the current segment
    split_start_s = 0.0  # when the current split began
    next_boundary_m = SPLIT_LENGTH_M

    for a, b in zip(points, points[1:]):
        segment_m = haversine_distance(
            a.latitude, a.longitude, b.latitude, b.longitude
        )
        segment_s = (b.timestamp - a.timestamp).total_seconds()
        segment_end_m = cumulative_m + segment_m

        # One long segment can cross several boundaries, hence a loop
        while segment_m > 0 and segment_end_m + EPSILON_M >= next_boundary_m:
            fraction = (next_boundary_m - cumulative_m) / segment_m
            fraction = min(max(fraction, 0.0), 1.0)
            boundary_s = cumulative_s + fraction * segment_s
            duration_s = boundary_s - split_start_s

            splits.append(
                Split(
                    number=len(splits) + 1,
                    distance_m=SPLIT_LENGTH_M,
                    duration_s=duration_s,
                    pace_s_per_km=_pace(SPLIT_LENGTH_M, duration_s),
                    is_partial=False,
                )
            )
            split_start_s = boundary_s
            next_boundary_m += SPLIT_LENGTH_M

        cumulative_m = segment_end_m
        cumulative_s += segment_s

    remainder_m = cumulative_m - len(splits) * SPLIT_LENGTH_M
    if remainder_m > EPSILON_M:
        duration_s = cumulative_s - split_start_s
        splits.append(
            Split(
                number=len(splits) + 1,
                distance_m=remainder_m,
                duration_s=duration_s,
                pace_s_per_km=_pace(remainder_m, duration_s),
                is_partial=True,
            )
        )

    return splits