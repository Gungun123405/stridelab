import math

EARTH_RADIUS_M = 6371000


def haversine_distance(lat1, lon1, lat2, lon2):
    """Great-circle distance in metres between two points given in degrees."""
    # Degrees to radians: Python's trig functions need radians
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)

    # a = squared sine of half the central angle
    a = (math.sin(delta_phi / 2) ** 2
         + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2) ** 2)

    # Central angle in radians
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))

    # Arc length = angle times radius
    return EARTH_RADIUS_M * c