import json
from datetime import datetime, timezone

from cleaning import clean_points
from phone_import import import_phone_points

# 2026-12-24 02:09:29.777 UTC, the first point of the park walk
BASE_MS = 1798078169777


def line(t=BASE_MS, lat=28.19, lon=76.63, acc=10.0, speed=1.2):
    return json.dumps({"t": t, "lat": lat, "lon": lon, "acc": acc, "speed": speed})


def test_valid_line_becomes_a_point():
    #Arrange
    text = line(lat=28.1906461, lon=76.6294069, acc=15.2, speed=1.16)

    #Act
    result = import_phone_points(text)

    #Assert
    assert len(result.points) == 1
    assert result.skipped == []
    point = result.points[0]
    assert point.latitude == 28.1906461
    assert point.longitude == 76.6294069
    assert point.accuracy == 15.2
    assert point.speed == 1.16


def test_millisecond_timestamp_becomes_utc_datetime():
    #Arrange
    text = line(t=BASE_MS)

    #Act
    point = import_phone_points(text).points[0]

    #Assert
    assert point.timestamp == datetime(
        2026, 12, 24, 2, 9, 29, 777000, tzinfo=timezone.utc
    )
    assert point.timestamp.utcoffset().total_seconds() == 0


def test_empty_text_gives_empty_result():
    #Act
    result = import_phone_points("")

    #Assert
    assert result.points == []
    assert result.skipped == []


def test_blank_lines_are_ignored():
    #Arrange
    text = "\n" + line() + "\n\n" + line(t=BASE_MS + 5000) + "\n"

    #Act
    result = import_phone_points(text)

    #Assert
    assert len(result.points) == 2
    assert result.skipped == []


def test_damaged_last_line_is_skipped_and_counted():
    #Arrange: a crash mid-write leaves a half line at the end
    good = line()
    damaged = line(t=BASE_MS + 5000)[:20]
    text = good + "\n" + damaged

    #Act
    result = import_phone_points(text)

    #Assert
    assert len(result.points) == 1
    assert len(result.skipped) == 1
    assert result.skipped[0].line_number == 2
    assert "JSON" in result.skipped[0].reason


def test_line_missing_a_field_is_skipped_with_a_reason():
    #Arrange
    text = json.dumps({"t": BASE_MS, "lon": 76.63})

    #Act
    result = import_phone_points(text)

    #Assert
    assert result.points == []
    assert "lat" in result.skipped[0].reason


def test_non_numeric_coordinate_is_skipped():
    #Arrange
    text = json.dumps({"t": BASE_MS, "lat": "abc", "lon": 76.63})

    #Act
    result = import_phone_points(text)

    #Assert
    assert result.points == []
    assert "lat" in result.skipped[0].reason


def test_out_of_range_latitude_is_skipped():
    #Arrange: GPSPoint's own validation rejects it
    text = line(lat=95.0)

    #Act
    result = import_phone_points(text)

    #Assert
    assert result.points == []
    assert "latitude" in result.skipped[0].reason


def test_line_that_is_not_an_object_is_skipped():
    #Act
    result = import_phone_points("[1, 2, 3]")

    #Assert
    assert result.points == []
    assert len(result.skipped) == 1


def test_timestamp_in_seconds_is_rejected():
    #Arrange: seconds instead of milliseconds would land in 1970
    text = line(t=BASE_MS // 1000)

    #Act
    result = import_phone_points(text)

    #Assert
    assert result.points == []
    assert "milliseconds" in result.skipped[0].reason


def test_out_of_order_lines_come_back_sorted():
    #Arrange
    text = line(t=BASE_MS + 10000) + "\n" + line(t=BASE_MS)

    #Act
    points = import_phone_points(text).points

    #Assert
    assert points[0].timestamp < points[1].timestamp


def test_missing_accuracy_and_speed_become_none():
    #Arrange
    text = json.dumps({"t": BASE_MS, "lat": 28.19, "lon": 76.63})

    #Act
    point = import_phone_points(text).points[0]

    #Assert
    assert point.accuracy is None
    assert point.speed is None


def test_negative_phone_speed_is_treated_as_missing():
    #Arrange
    text = line(speed=-1.0)

    #Act
    result = import_phone_points(text)

    #Assert: the point is kept, only the unusable speed is dropped
    assert len(result.points) == 1
    assert result.points[0].speed is None


def test_poor_accuracy_point_survives_import_and_is_removed_by_cleaning():
    #Arrange: the 100 m first-fix reading seen at the start of real recordings
    rows = [
        line(t=BASE_MS, lat=28.19000, acc=15.0),
        line(t=BASE_MS + 5000, lat=28.19001, acc=100.0),
        line(t=BASE_MS + 10000, lat=28.19002, acc=5.0),
    ]

    #Act
    imported = import_phone_points("\n".join(rows))
    cleaned = clean_points(imported.points)

    #Assert: importing keeps the raw data; cleaning is a separate step
    assert len(imported.points) == 3
    assert len(cleaned.points) == 2
    assert cleaned.dropped_poor_accuracy == 1