import pytest
from fastapi.testclient import TestClient

from distance import haversine_distance
from main import app

client = TestClient(app)


def json_point(lat, lon, seconds, **extra):
    stamp = f"2026-12-19T07:{seconds // 60:02d}:{seconds % 60:02d}Z"
    return {"latitude": lat, "longitude": lon, "timestamp": stamp, **extra}


def gpx_text(*rows):
    points = "".join(
        f'<trkpt lat="{lat}" lon="{lon}"><time>2026-12-19T07:{s // 60:02d}:{s % 60:02d}Z</time></trkpt>'
        for lat, lon, s in rows
    )
    return (
        '<?xml version="1.0"?><gpx version="1.1" creator="test" '
        'xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>'
        f"{points}</trkseg></trk></gpx>"
    )


def test_health_check():
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_gpx_upload_is_analyzed():
    #Arrange
    content = gpx_text((28.0, 77.0, 0), (28.001, 77.0, 30), (28.002, 77.0, 60))

    #Act
    response = client.post(
        "/analyze/gpx", content=content, headers={"Content-Type": "application/gpx+xml"}
    )

    #Assert
    assert response.status_code == 200
    body = response.json()
    assert body["summary"]["total_distance_m"] == pytest.approx(
        haversine_distance(28.0, 77.0, 28.002, 77.0)
    )
    assert body["summary"]["elapsed_s"] == 60
    assert body["cleaning"]["points_used"] == 3


def test_invalid_gpx_is_rejected():
    response = client.post("/analyze/gpx", content="not xml at all")

    assert response.status_code == 422
    assert "XML" in response.json()["detail"]


def test_json_points_are_analyzed():
    #Arrange: about 222 m, so one partial split
    points = [
        json_point(28.0, 77.0, 0),
        json_point(28.001, 77.0, 30),
        json_point(28.002, 77.0, 60),
    ]

    #Act
    response = client.post("/analyze/points", json=points)

    #Assert
    assert response.status_code == 200
    body = response.json()
    assert len(body["splits"]) == 1
    assert body["splits"][0]["is_partial"] is True
    assert body["cleaning"]["points_used"] == 3


def test_timestamp_without_zone_is_rejected():
    #Arrange
    point = {"latitude": 28.0, "longitude": 77.0, "timestamp": "2026-12-19T07:00:00"}

    #Act
    response = client.post("/analyze/points", json=[point])

    #Assert
    assert response.status_code == 422
    assert "timestamp" in response.json()["detail"]


def test_out_of_order_points_are_rejected():
    #Arrange
    points = [json_point(28.0, 77.0, 60), json_point(28.001, 77.0, 0)]

    #Act
    response = client.post("/analyze/points", json=points)

    #Assert
    assert response.status_code == 422
    assert "time order" in response.json()["detail"]


def test_missing_field_is_rejected():
    response = client.post("/analyze/points", json=[{"latitude": 28.0, "longitude": 77.0}])

    assert response.status_code == 422


def test_glitch_is_reported_in_cleaning_summary():
    #Arrange: the third reading is about 500 m away after one second
    points = [
        json_point(0.0, 0.0, 0),
        json_point(0.0, 0.00003, 1),
        json_point(0.0, 0.0045, 2),
        json_point(0.0, 0.00006, 3),
    ]

    #Act
    response = client.post("/analyze/points", json=points)

    #Assert
    assert response.status_code == 200
    cleaning = response.json()["cleaning"]
    assert cleaning["points_in"] == 4
    assert cleaning["points_used"] == 3
    assert cleaning["dropped_jumps"] == 1


def test_empty_list_is_rejected():
    response = client.post("/analyze/points", json=[])

    assert response.status_code == 422