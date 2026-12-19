from datetime import datetime, timezone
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
    point = GPSPoint(latitude=28.0, longitude=77.0, timestamp=timestamp, elevation=elevation, accuracy=accuracy)

    #Assert
    assert point.elevation == elevation
    assert point.accuracy == accuracy

def test_point_cannot_be_modified():
    #Arrange
    timestamp = datetime(2026, 12, 19, 7, 0, 0, tzinfo=timezone.utc)

    #Act
    point = GPSPoint(latitude=28.0, longitude=77.0, timestamp=timestamp, elevation=215.0, accuracy=5.0)

    #Assert
    with pytest.raises(FrozenInstanceError):
        point.latitude = 79.0