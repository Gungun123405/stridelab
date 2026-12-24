from datetime import datetime, timedelta, timezone
from dataclasses import FrozenInstanceError
from models import GPSPoint
import pytest


def test_point_without_optional_fields_has_none():
    #Arrange
    timestamp = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)

    #Act
    point = GPSPoint(latitude=28.0, longitude=77.0, timestamp=timestamp)

    #Assert
    assert point.elevation is None
    assert point.accuracy is None


def test_point_keeps_optional_fields():
    #Arrange
    timestamp = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)
    elevation = 215.0
    accuracy = 5.0

    #Act
    point = GPSPoint(latitude=28.0, longitude=77.0, timestamp=timestamp,
                     elevation=elevation, accuracy=accuracy)

    #Assert
    assert point.elevation == elevation
    assert point.accuracy == accuracy


def test_point_cannot_be_modified():
    #Arrange
    timestamp = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)
    point = GPSPoint(latitude=28.0, longitude=77.0, timestamp=timestamp)

    #Act and Assert
    with pytest.raises(FrozenInstanceError):
        point.latitude = 79.0


def test_latitude_too_high():
    #Arrange
    timestamp = datetime(2026, 12, 19, 13, 0, 0, tzinfo=timezone.utc)

    #Act and Assert
    with pytest.raises(ValueError, match="latitude"):
        GPSPoint(latitude=91.0, longitude=77.0, timestamp=timestamp)


def test_latitude_too_low():
    #Arrange
    timestamp = datetime(2026, 12, 19, 13, 30, 45, tzinfo=timezone.utc)

    #Act and Assert
    with pytest.raises(ValueError, match="latitude"):
        GPSPoint(latitude=-91.0, longitude=77.0, timestamp=timestamp)


def test_latitude_upper_boundary_is_valid():
    #Arrange
    timestamp = datetime(2026, 12, 19, 13, 0, 0, tzinfo=timezone.utc)

    #Act
    point = GPSPoint(latitude=90.0, longitude=77.0, timestamp=timestamp)

    #Assert
    assert point.latitude == 90.0


def test_latitude_lower_boundary_is_valid():
    #Arrange
    timestamp = datetime(2026, 12, 19, 13, 0, 0, tzinfo=timezone.utc)

    #Act
    point = GPSPoint(latitude=-90.0, longitude=77.0, timestamp=timestamp)

    #Assert
    assert point.latitude == -90.0


def test_longitude_too_high():
    #Arrange
    timestamp = datetime(2026, 12, 19, 13, 0, 0, tzinfo=timezone.utc)

    #Act and Assert
    with pytest.raises(ValueError, match="longitude"):
        GPSPoint(latitude=28.0, longitude=180.1, timestamp=timestamp)


def test_longitude_too_low():
    #Arrange
    timestamp = datetime(2026, 12, 19, 13, 0, 0, tzinfo=timezone.utc)

    #Act and Assert
    with pytest.raises(ValueError, match="longitude"):
        GPSPoint(latitude=28.0, longitude=-180.1, timestamp=timestamp)


def test_longitude_upper_boundary_is_valid():
    #Arrange
    timestamp = datetime(2026, 12, 19, 13, 0, 0, tzinfo=timezone.utc)

    #Act
    point = GPSPoint(latitude=28.0, longitude=180.0, timestamp=timestamp)

    #Assert
    assert point.longitude == 180.0


def test_longitude_lower_boundary_is_valid():
    #Arrange
    timestamp = datetime(2026, 12, 19, 13, 0, 0, tzinfo=timezone.utc)

    #Act
    point = GPSPoint(latitude=28.0, longitude=-180.0, timestamp=timestamp)

    #Assert
    assert point.longitude == -180.0


def test_naive_timestamp_is_rejected():
    #Arrange: no tzinfo, so Python cannot say which moment this is
    naive_timestamp = datetime(2026, 12, 19, 7, 0, 0)

    #Act and Assert
    with pytest.raises(ValueError, match="timestamp"):
        GPSPoint(latitude=28.0, longitude=77.0, timestamp=naive_timestamp)


def test_non_utc_timestamp_is_converted_to_utc():
    #Arrange: 12:30 in India (UTC+5:30) is 07:00 UTC
    india = timezone(timedelta(hours=5, minutes=30))
    india_timestamp = datetime(2026, 12, 19, 12, 30, 0, tzinfo=india)

    #Act
    point = GPSPoint(latitude=28.0, longitude=77.0, timestamp=india_timestamp)

    #Assert: equality alone would pass even without conversion, so check the offset
    assert point.timestamp.utcoffset() == timedelta(0)
    assert point.timestamp.hour == 7
    assert point.timestamp.minute == 0


def test_negative_accuracy_is_rejected():
    #Arrange
    timestamp = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)

    #Act and Assert
    with pytest.raises(ValueError, match="accuracy"):
        GPSPoint(latitude=28.0, longitude=77.0, timestamp=timestamp, accuracy=-1.0)


def test_zero_accuracy_is_valid():
    #Arrange
    timestamp = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)

    #Act
    point = GPSPoint(latitude=28.0, longitude=77.0, timestamp=timestamp, accuracy=0.0)

    #Assert
    assert point.accuracy == 0.0

def test_nan_latitude_is_rejected():
    #Arrange
    timestamp = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)

    #Act and Assert
    with pytest.raises(ValueError, match="latitude"):
        GPSPoint(latitude=float("nan"), longitude=77.0, timestamp=timestamp)


def test_infinite_elevation_is_rejected():
    #Arrange
    timestamp = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)

    #Act and Assert
    with pytest.raises(ValueError, match="elevation"):
        GPSPoint(latitude=28.0, longitude=77.0, timestamp=timestamp,
                 elevation=float("inf"))


def test_speed_defaults_to_none():
    #Arrange
    timestamp = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)

    #Act
    point = GPSPoint(latitude=28.0, longitude=77.0, timestamp=timestamp)

    #Assert
    assert point.speed is None


def test_point_keeps_speed():
    #Arrange
    timestamp = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)

    #Act
    point = GPSPoint(latitude=28.0, longitude=77.0, timestamp=timestamp, speed=1.4)

    #Assert
    assert point.speed == 1.4


def test_negative_speed_is_rejected():
    #Arrange
    timestamp = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)

    #Act and Assert
    with pytest.raises(ValueError, match="speed"):
        GPSPoint(latitude=28.0, longitude=77.0, timestamp=timestamp, speed=-0.5)


def test_zero_speed_is_valid():
    #Arrange
    timestamp = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)

    #Act
    point = GPSPoint(latitude=28.0, longitude=77.0, timestamp=timestamp, speed=0.0)

    #Assert
    assert point.speed == 0.0


def test_nan_speed_is_rejected():
    #Arrange
    timestamp = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)

    #Act and Assert
    with pytest.raises(ValueError, match="speed"):
        GPSPoint(latitude=28.0, longitude=77.0, timestamp=timestamp,
                 speed=float("nan"))