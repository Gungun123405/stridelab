from datetime import datetime, timedelta, timezone

import pytest

from distance import haversine_distance
from metrics import summarize_run
from models import GPSPoint

START = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)


def make_point(lat, lon, seconds):
    return GPSPoint(
        latitude=lat,
        longitude=lon,
        timestamp=START + timedelta(seconds=seconds),
    )


def test_empty_run_is_rejected():
    with pytest.raises(ValueError, match="at least one point"):
        summarize_run([])


def test_single_point_has_zero_distance_and_no_pace():
    #Arrange
    points = [make_point(28.0, 77.0, 0)]

    #Act
    summary = summarize_run(points)

    #Assert
    assert summary.total_distance_m == 0
    assert summary.elapsed_s == 0
    assert summary.average_pace_s_per_km is None


def test_two_points_distance_matches_haversine():
    #Arrange
    a = make_point(28.0, 77.0, 0)
    b = make_point(28.01, 77.01, 60)
    expected = haversine_distance(28.0, 77.0, 28.01, 77.01)

    #Act
    summary = summarize_run([a, b])

    #Assert
    assert summary.total_distance_m == pytest.approx(expected)


def test_three_points_distance_is_sum_of_segments():
    #Arrange
    a = make_point(28.00, 77.00, 0)
    b = make_point(28.01, 77.00, 60)
    c = make_point(28.01, 77.01, 120)
    expected = (
        haversine_distance(28.00, 77.00, 28.01, 77.00)
        + haversine_distance(28.01, 77.00, 28.01, 77.01)
    )

    #Act
    summary = summarize_run([a, b, c])

    #Assert
    assert summary.total_distance_m == pytest.approx(expected)


def test_same_path_in_reverse_has_same_distance():
    #Arrange: same three places, visited in the opposite order (times still increase)
    forward = [
        make_point(28.00, 77.00, 0),
        make_point(28.01, 77.00, 60),
        make_point(28.01, 77.01, 120),
    ]
    backward = [
        make_point(28.01, 77.01, 0),
        make_point(28.01, 77.00, 60),
        make_point(28.00, 77.00, 120),
    ]

    #Act
    forward_summary = summarize_run(forward)
    backward_summary = summarize_run(backward)

    #Assert
    assert forward_summary.total_distance_m == pytest.approx(
        backward_summary.total_distance_m
    )


def test_elapsed_time_is_last_minus_first():
    #Arrange
    points = [
        make_point(28.0, 77.0, 0),
        make_point(28.001, 77.0, 60),
        make_point(28.002, 77.0, 150),
    ]

    #Act
    summary = summarize_run(points)

    #Assert
    assert summary.elapsed_s == 150


def test_average_pace_is_seconds_per_kilometre():
    #Arrange: 0.0089932 degrees of longitude on the equator is about 1000 m
    points = [
        make_point(0.0, 0.0, 0),
        make_point(0.0, 0.0089932, 300),
    ]

    #Act
    summary = summarize_run(points)

    #Assert: 300 s over 1 km is 300 s/km
    assert summary.average_pace_s_per_km == pytest.approx(300, rel=1e-3)


def test_pace_is_none_when_no_distance_covered():
    #Arrange: standing still for a minute
    points = [
        make_point(28.0, 77.0, 0),
        make_point(28.0, 77.0, 60),
    ]

    #Act
    summary = summarize_run(points)

    #Assert
    assert summary.total_distance_m == 0
    assert summary.elapsed_s == 60
    assert summary.average_pace_s_per_km is None


def test_out_of_order_points_are_rejected():
    #Arrange: the second point is earlier than the first
    points = [
        make_point(28.0, 77.0, 60),
        make_point(28.001, 77.0, 0),
    ]

    #Act and Assert
    with pytest.raises(ValueError, match="time order"):
        summarize_run(points)