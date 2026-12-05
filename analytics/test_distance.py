from distance import haversine_distance
import pytest
import math


earth_radius_m = 6371000

def test_identical_points_give_zero_distance():
    #Arrange
    lat, lon = 28.0, 77.0

    #Act
    result = haversine_distance(lat, lon, lat, lon)

    #Assert
    assert result == 0

def test_latitude_separation():
    #Arrange
    lat1, lat2, lon = 28.0, 29.0, 77.0
    expected = math.radians((lat2-lat1))*earth_radius_m

    #Act
    distance = haversine_distance(lat1, lon, lat2, lon)

    #Assert
    assert distance == pytest.approx(expected) #1 degree converted to radians times the radius(6,371,000m)


def test_longitude_separation_equator():
    #Arrange
    lat, lon1, lon2 = 0.0, 77.0, 78.0
    radian_difference = math.radians((lon2-lon1))
    expected = radian_difference*earth_radius_m

    #Act
    distance = haversine_distance(lat, lon1, lat, lon2)

    #Assert
    assert distance == pytest.approx(expected)

def test_longitude_separation_latitude():
    #Arrange
    lat, lon1, lon2 = 60.0, 77.0, 78.0
    cos_factor = math.cos(math.radians(lat))
    expected = cos_factor * math.radians(lon2-lon1) * earth_radius_m

    #Act
    distance = haversine_distance(lat, lon1, lat, lon2)

    #Assert
    assert distance == pytest.approx(expected, rel=1e-4) #tight enough to catch a missing cosine 


def test_distance_is_symmetric():
    #Arrange
    lat1, lon1, lat2, lon2 = 28.0, 77.0, 29.0, 78.0

    #Act
    distance = haversine_distance(lat1, lon1, lat2, lon2)
    reversed_distance = haversine_distance(lat2, lon2, lat1, lon1)

    #Assert
    assert distance == pytest.approx(reversed_distance)


def test_ratio_between_equator_and_60_north():
    #Arrange
    lon1, lon2 = 77.0, 78.0

    #Act
    equator_distance = haversine_distance(0.0, lon1, 0.0, lon2)
    north_distance = haversine_distance(60.0, lon1, 60.0, lon2)

    #Assert: same longitude gap, so cos(60°) = 0.5 should halve the distance
    assert north_distance == pytest.approx(0.5 * equator_distance, rel=1e-4)

def test_distance_matches_reference_between_two_cities():
    #Arrange
    lat1, lon1 = 27.075023, 74.925993
    lat2, lon2 = 24.728641, 83.283434
    # Reference: straight-line distance from Google Maps' measure tool, 875.49 km.
    # The figure is rounded to 10 m, and the tool appears to use a spherical model,
    # so this checks our code against an outside number, not sphere vs real Earth.
    reference_m = 875490

    #Act
    distance = haversine_distance(lat1, lon1, lat2, lon2)

    #Assert: ~9 m allowed; observed gap was under 1 m
    assert distance == pytest.approx(reference_m, rel=1e-5)