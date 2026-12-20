import math
from datetime import datetime, timedelta, timezone

import pytest

from distance import EARTH_RADIUS_M
from metrics import summarize_run
from models import GPSPoint
from splits import compute_splits

START = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)


def point_at(distance_m, seconds):
    """A point on the equator, distance_m east of the origin, seconds after START.

    On the equator one degree of longitude is a fixed length, so the distance
    between two such points is exactly the difference of their distance_m values.
    """
    return GPSPoint(
        latitude=0.0,
        longitude=math.degrees(distance_m / EARTH_RADIUS_M),
        timestamp=START + timedelta(seconds=seconds),
    )


def make_run(*pairs):
    return [point_at(distance_m, seconds) for distance_m, seconds in pairs]


def test_empty_run_is_rejected():
    with pytest.raises(ValueError, match="at least one point"):
        compute_splits([])


def test_out_of_order_points_are_rejected():
    #Arrange
    points = make_run((0, 60), (500, 0))

    #Act and Assert
    with pytest.raises(ValueError, match="time order"):
        compute_splits(points)


def test_single_point_has_no_splits():
    assert compute_splits(make_run((0, 0))) == []


def test_no_distance_has_no_splits():
    #Arrange: standing still for a minute
    points = make_run((0, 0), (0, 60))

    #Act and Assert
    assert compute_splits(points) == []


def test_run_shorter_than_one_km_is_one_partial_split():
    #Arrange
    points = make_run((0, 0), (600, 200))

    #Act
    splits = compute_splits(points)

    #Assert
    assert len(splits) == 1
    assert splits[0].is_partial is True
    assert splits[0].distance_m == pytest.approx(600)
    assert splits[0].duration_s == pytest.approx(200)
    assert splits[0].pace_s_per_km == pytest.approx(200 / 0.6)


def test_exact_kilometres_give_full_splits_and_no_partial():
    #Arrange: points land exactly on the 1 km and 2 km marks
    points = make_run((0, 0), (1000, 300), (2000, 600))

    #Act
    splits = compute_splits(points)

    #Assert
    assert len(splits) == 2
    for split in splits:
        assert split.is_partial is False
        assert split.distance_m == pytest.approx(1000)
        assert split.duration_s == pytest.approx(300)


def test_boundary_inside_a_segment_is_interpolated():
    #Arrange: constant speed (1000 m per 300 s); the 1 km and 2 km marks fall
    # between points, so their times must be estimated by proportion
    points = make_run((0, 0), (1500, 450), (2500, 750))

    #Act
    splits = compute_splits(points)

    #Assert
    assert len(splits) == 3
    assert splits[0].distance_m == pytest.approx(1000)
    assert splits[0].duration_s == pytest.approx(300)
    assert splits[1].distance_m == pytest.approx(1000)
    assert splits[1].duration_s == pytest.approx(300)
    assert splits[2].is_partial is True
    assert splits[2].distance_m == pytest.approx(500)
    assert splits[2].duration_s == pytest.approx(150)


def test_split_totals_match_run_totals():
    #Arrange: varying speed, one boundary inside a segment, a partial at the end
    points = make_run((0, 0), (400, 150), (1300, 420), (2100, 700), (2750, 900))

    #Act
    splits = compute_splits(points)
    summary = summarize_run(points)

    #Assert: however the run is cut, the pieces must add up to the whole
    assert sum(s.distance_m for s in splits) == pytest.approx(summary.total_distance_m)
    assert sum(s.duration_s for s in splits) == pytest.approx(summary.elapsed_s)


def test_splits_are_numbered_from_one():
    #Arrange
    points = make_run((0, 0), (400, 150), (1300, 420), (2100, 700), (2750, 900))

    #Act
    splits = compute_splits(points)

    #Assert
    assert [s.number for s in splits] == [1, 2, 3]


def test_split_pace_is_seconds_per_kilometre():
    #Arrange: a full km in 270 s, then half a km in 150 s
    points = make_run((0, 0), (1000, 270), (1500, 420))

    #Act
    splits = compute_splits(points)

    #Assert
    assert splits[0].pace_s_per_km == pytest.approx(270)
    assert splits[1].is_partial is True
    assert splits[1].pace_s_per_km == pytest.approx(300)