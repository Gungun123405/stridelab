import math
from datetime import datetime, timedelta, timezone

import pytest

from cleaning import clean_points
from distance import EARTH_RADIUS_M
from models import GPSPoint

START = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)


def point_at(distance_m, seconds, accuracy=None):
    """A point on the equator, distance_m east of the origin, seconds after START."""
    return GPSPoint(
        latitude=0.0,
        longitude=math.degrees(distance_m / EARTH_RADIUS_M),
        timestamp=START + timedelta(seconds=seconds),
        accuracy=accuracy,
    )


def test_clean_run_is_unchanged():
    #Arrange: a steady 3 m/s
    points = [point_at(3 * i, i) for i in range(10)]

    #Act
    result = clean_points(points)

    #Assert
    assert result.points == points
    assert result.dropped_poor_accuracy == 0
    assert result.dropped_duplicates == 0
    assert result.dropped_jumps == 0


def test_exact_duplicate_is_dropped():
    #Arrange
    points = [point_at(0, 0), point_at(0, 0), point_at(3, 1)]

    #Act
    result = clean_points(points)

    #Assert
    assert len(result.points) == 2
    assert result.dropped_duplicates == 1


def test_same_timestamp_different_position_is_dropped():
    #Arrange: two readings at the same instant; the first one wins
    points = [point_at(0, 0), point_at(5, 0), point_at(3, 1)]

    #Act
    result = clean_points(points)

    #Assert
    assert len(result.points) == 2
    assert result.dropped_duplicates == 1


def test_impossible_jump_is_dropped_and_run_recovers():
    #Arrange: the third reading is 500 m away after one second
    points = [point_at(0, 0), point_at(3, 1), point_at(500, 2), point_at(9, 3)]

    #Act
    result = clean_points(points)

    #Assert: later points are compared with the last kept point, so the run recovers
    assert len(result.points) == 3
    assert result.dropped_jumps == 1
    assert result.points[-1] == points[-1]


def test_poor_accuracy_point_is_dropped():
    #Arrange
    points = [
        point_at(0, 0, accuracy=5.0),
        point_at(3, 1, accuracy=80.0),
        point_at(6, 2, accuracy=5.0),
    ]

    #Act
    result = clean_points(points)

    #Assert
    assert len(result.points) == 2
    assert result.dropped_poor_accuracy == 1


def test_missing_accuracy_and_accuracy_at_the_limit_are_kept():
    #Arrange
    points = [point_at(0, 0), point_at(3, 1, accuracy=50.0)]

    #Act
    result = clean_points(points)

    #Assert
    assert len(result.points) == 2
    assert result.dropped_poor_accuracy == 0


def test_input_list_is_not_modified():
    #Arrange
    points = [point_at(0, 0), point_at(3, 1), point_at(500, 2), point_at(9, 3)]
    original = list(points)

    #Act
    result = clean_points(points)

    #Assert
    assert points == original
    assert result.points is not points


def test_out_of_order_points_are_rejected():
    #Arrange
    points = [point_at(0, 60), point_at(3, 0)]

    #Act and Assert
    with pytest.raises(ValueError, match="time order"):
        clean_points(points)


def test_empty_input_gives_empty_result():
    #Act
    result = clean_points([])

    #Assert
    assert result.points == []
    assert result.dropped_duplicates == 0


def test_custom_speed_limit_is_respected():
    #Arrange: 9 m in one second
    points = [point_at(0, 0), point_at(9, 1)]

    #Act
    default_result = clean_points(points)
    strict_result = clean_points(points, max_speed_m_s=5.0)

    #Assert
    assert len(default_result.points) == 2
    assert len(strict_result.points) == 1
    assert strict_result.dropped_jumps == 1