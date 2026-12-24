from dataclasses import asdict
from datetime import datetime

from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel

from cleaning import clean_points
from gpx_parser import parse_gpx
from metrics import summarize_run
from models import GPSPoint
from splits import compute_splits

from phone_import import import_phone_points

app = FastAPI(title="StrideLab analytics")


class PointIn(BaseModel):
    latitude: float
    longitude: float
    timestamp: datetime
    elevation: float | None = None
    accuracy: float | None = None
    speed: float | None = None

def analyze(points: list[GPSPoint]) -> dict:
    cleaned = clean_points(points)
    if not cleaned.points:
        raise ValueError("no usable points after cleaning")

    return {
        "summary": asdict(summarize_run(cleaned.points)),
        "splits": [asdict(split) for split in compute_splits(cleaned.points)],
        "cleaning": {
            "points_in": len(points),
            "points_used": len(cleaned.points),
            "dropped_poor_accuracy": cleaned.dropped_poor_accuracy,
            "dropped_duplicates": cleaned.dropped_duplicates,
            "dropped_jumps": cleaned.dropped_jumps,
        },
    }


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/analyze/gpx")
async def analyze_gpx(request: Request):
    body = await request.body()
    try:
        return analyze(parse_gpx(body))
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@app.post("/analyze/points")
def analyze_points(points_in: list[PointIn]):
    try:
        points = [GPSPoint(**point.model_dump()) for point in points_in]
        return analyze(points)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

@app.post("/analyze/phone")
async def analyze_phone(request: Request):
    body = await request.body()
    # errors="replace": a line cut off mid-character becomes invalid JSON and is skipped
    imported = import_phone_points(body.decode("utf-8", errors="replace"))
    try:
        if not imported.points:
            raise ValueError("no valid points in the file")
        report = analyze(imported.points)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    report["import"] = {"lines_skipped": len(imported.skipped)}
    return report