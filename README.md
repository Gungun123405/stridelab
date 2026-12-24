# StrideLab

StrideLab is a mobile-first running analytics platform. It tracks users' runs with GPS, analyzes their running history, and offers personalized guidance through an AI running coach.

## Status

Early development. The Python analytics service is built and tested, and a throwaway mobile prototype has shown that background GPS recording works on a real phone.

### Analytics service (`analytics/`)

- Haversine distance between GPS points
- A validated GPS point type: coordinate ranges, timestamps stored in UTC, and optional elevation, accuracy and speed
- Run summary: total distance, elapsed time, average pace
- 1 km splits with interpolated boundaries
- GPX file parsing
- An importer for the phone's recording format
- GPS cleaning: duplicate points, impossible jumps, poor accuracy
- A FastAPI service exposing the analysis

### Mobile prototype (separate throwaway project, not in this repo)

An Expo development build for Android that records GPS in the background and saves every point to a file immediately. One 31-minute walk with the screen locked, on one phone, produced a continuous recording with a point about every 5 seconds. Other phones, battery-saver settings, longer sessions and recovery after the app is killed have not been tested yet.

### Not built yet

The real mobile app, web dashboard, Node.js backend, database, authentication, sync, machine learning, the activity classifier and the AI coach.

### Known limitations

- Pace is calculated from elapsed time, so pauses and the wait for the first GPS fix are counted. There is no separate moving time yet, so a recording of a phone sitting still gives a meaningless pace.
- The cleaning thresholds (50 m accuracy, 12 m/s speed) are initial values, checked against only a few real recordings and not tuned.

## Planned stack

- Mobile: React Native, Expo, TypeScript
- Web: Next.js
- Backend: Node.js, Express
- Analytics and AI: Python, FastAPI
- Database: MySQL

## Repository layout

- `analytics/` - Python analytics service and its tests
- `apps/`, `backend/`, `database/`, `docs/` - placeholders for later work

## Local setup (analytics service)

Requires Python 3.11 or newer. These steps are for Windows PowerShell.

```powershell
cd analytics
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

If PowerShell refuses to run the activation script, allow local scripts for your user with `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` and try again.

### Run the tests

```powershell
pytest
```

### Run the service

```powershell
uvicorn main:app --reload
```

Then open http://127.0.0.1:8000/docs for interactive API documentation.

## API endpoints

- `GET /health` - service status
- `POST /analyze/gpx` - the GPX file as the request body
- `POST /analyze/points` - a JSON list of points, each with `latitude`, `longitude`, a `timestamp` that includes a time zone, and optional `elevation`, `accuracy` and `speed`
- `POST /analyze/phone` - the phone recording file (format below) as the request body

Each analysis returns a summary, 1 km splits and cleaning counts. `/analyze/phone` also reports how many lines of the file were skipped.

## Phone recording format

The prototype writes one JSON object per line:

| Field | Meaning |
|---|---|
| `t` | Time of the reading, in Unix milliseconds (UTC) |
| `lat`, `lon` | Position in degrees |
| `acc` | Accuracy in metres (optional) |
| `speed` | Speed in metres per second as reported by the phone (optional) |

One object per line means a crash can damage at most the last line. The importer skips and counts damaged lines, rejects timestamps that look like seconds instead of milliseconds, and sorts points by time.

To analyze a recording while the service is running:

```powershell
curl.exe -X POST --data-binary "@C:\path\to\recording.jsonl" http://127.0.0.1:8000/analyze/phone
```

Real recordings contain real locations. Keep them outside the repository.