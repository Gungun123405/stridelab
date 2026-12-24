import math
from datetime import datetime, timedelta, timezone

import pytest

from distance import EARTH_RADIUS_M
from metrics import moving_time_s, summarize_run
from models import GPSPoint

START = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)


def point_at(distance_m, seconds):
    """A point on the equator, distance_m east of the origin, seconds after START."""
    return GPSPoint(
        latitude=0.0,
        longitude=math.degrees(distance_m / EARTH_RADIUS_M),
        timestamp=START + timedelta(seconds=seconds),
    )


def make_run(*pairs):
    return [point_at(distance_m, seconds) for distance_m, seconds in pairs]


# A steady 3 m/s, one point every 5 seconds: 45 s long, 135 m
STEADY = [(15 * i, 5 * i) for i in range(10)]

# 3 m/s for 20 s, standing still for 30 s, then 3 m/s for 20 s.
# 70 s elapsed, 40 s moving, 120 m covered.
WITH_A_STOP = [
    (0, 0), (15, 5), (30, 10), (45, 15), (60, 20),
    (60, 25), (60, 30), (60, 35), (60, 40), (60, 45), (60, 50),
    (75, 55), (90, 60), (105, 65), (120, 70),
]


# ---------- Part A: moving_time_s ----------

def test_empty_run_is_rejected():
    with pytest.raises(ValueError, match="at least one point"):
        moving_time_s([])


def test_out_of_order_points_are_rejected():
    #Arrange
    points = make_run((0, 60), (10, 0))

    #Act and Assert
    with pytest.raises(ValueError, match="time order"):
        moving_time_s(points)


def test_single_point_has_no_moving_time():
    assert moving_time_s(make_run((0, 0))) == 0


def test_run_that_never_stops_is_moving_the_whole_time():
    #Arrange
    points = make_run(*STEADY)

    #Act
    result = moving_time_s(points)

    #Assert
    assert result == pytest.approx(45)


def test_a_stop_in_the_middle_is_not_counted():
    #Arrange
    points = make_run(*WITH_A_STOP)

    #Act
    result = moving_time_s(points)

    #Assert
    assert result == pytest.approx(40)


def test_standing_still_has_no_moving_time():
    #Arrange: a minute without any movement
    points = make_run((0, 0), (0, 30), (0, 60))

    #Act and Assert
    assert moving_time_s(points) == 0


def test_speed_just_below_the_threshold_counts_as_stopped():
    #Arrange: 2 m in 5 s is 0.4 m/s, under the 0.5 m/s default
    points = make_run((0, 0), (2, 5))

    #Act and Assert
    assert moving_time_s(points) == 0


def test_speed_just_above_the_threshold_counts_as_moving():
    #Arrange: 3 m in 5 s is 0.6 m/s, over the 0.5 m/s default
    points = make_run((0, 0), (3, 5))

    #Act and Assert
    assert moving_time_s(points) == pytest.approx(5)


def test_threshold_can_be_changed():
    #Arrange: 5 m in 5 s is 1 m/s
    points = make_run((0, 0), (5, 5))

    #Act
    default_result = moving_time_s(points)
    strict_result = moving_time_s(points, min_speed_m_s=2.0)

    #Assert
    assert default_result == pytest.approx(5)
    assert strict_result == 0


def test_a_long_gap_in_the_data_is_not_counted_as_moving():
    #Arrange: 200 m over 120 s with no readings in between.
    # Rule: if the tracking was silent for too long, we do not know what happened,
    # so we do not give credit for movement.
    points = make_run((0, 0), (200, 120))

    #Act
    default_result = moving_time_s(points)
    lenient_result = moving_time_s(points, max_gap_s=300)

    #Assert
    assert default_result == 0
    assert lenient_result == pytest.approx(120)


def test_input_list_is_not_modified():
    #Arrange
    points = make_run(*WITH_A_STOP)
    original = list(points)

    #Act
    moving_time_s(points)

    #Assert
    assert points == original


# ---------- Part B: moving time inside the run summary ----------
# Do these after Part A passes. They need two new fields on RunSummary:
# moving_time_s and moving_pace_s_per_km.

def test_summary_moving_time_equals_elapsed_for_a_steady_run():
    #Arrange
    points = make_run(*STEADY)

    #Act
    summary = summarize_run(points)

    #Assert
    assert summary.moving_time_s == pytest.approx(45)
    assert summary.moving_pace_s_per_km == pytest.approx(
        summary.average_pace_s_per_km
    )


def test_summary_moving_pace_ignores_the_stop():
    #Arrange
    points = make_run(*WITH_A_STOP)

    #Act
    summary = summarize_run(points)

    #Assert: 40 s moving over 0.12 km, against 70 s elapsed over 0.12 km
    assert summary.elapsed_s == pytest.approx(70)
    assert summary.moving_time_s == pytest.approx(40)
    assert summary.moving_pace_s_per_km == pytest.approx(40 / 0.12, rel=1e-3)
    assert summary.average_pace_s_per_km == pytest.approx(70 / 0.12, rel=1e-3)
    assert summary.moving_pace_s_per_km < summary.average_pace_s_per_km


def test_summary_of_a_run_that_never_moved_has_no_moving_pace():
    #Arrange
    points = make_run((0, 0), (0, 60))

    #Act
    summary = summarize_run(points)

    #Assert
    assert summary.moving_time_s == 0
    assert summary.moving_pace_s_per_km is None


def test_summary_of_a_single_point_has_no_moving_pace():
    #Act
    summary = summarize_run(make_run((0, 0)))

    #Assert
    assert summary.moving_time_s == 0
    assert summary.moving_pace_s_per_km is None