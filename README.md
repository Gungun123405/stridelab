# StrideLab

StrideLab is a mobile-first running analytics platform. It tracks users' runs with GPS, analyzes their running history, and offers personalized guidance through an AI running coach.

## Status

Early development. Only the Python analytics service is built so far, and it is tested:

- Haversine distance between GPS points
- A validated GPS point type (coordinate ranges, timestamps stored in UTC)
- Run summary: total distance, elapsed time, average pace
- 1 km splits with interpolated boundaries
- GPX file parsing
- GPS cleaning: duplicate points, impossible jumps, poor accuracy
- A FastAPI service exposing the analysis

Not built yet: the mobile app, web dashboard, Node.js backend, database, authentication, sync, machine learning and the AI coach.

The cleaning thresholds (50 m accuracy, 12 m/s speed) are initial guesses and have not been tuned on real recordings.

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

Endpoints:

- `GET /health`
- `POST