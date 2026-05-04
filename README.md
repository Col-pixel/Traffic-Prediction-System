# Intelligent Traffic Prediction System

A production-style Flask dashboard for **traffic prediction, scenario analysis, and traffic-flow simulation**.

## What this version does
- Trains a regression model on the provided traffic dataset.
- Uses recursive time-series forecasting to project future hours.
- Lets you choose **junction, day of week, and hour of travel**.
- Applies **weather and event pressure** as operational modifiers.
- Renders multiple analytics charts and a road-traffic animation.

## Run locally
```bash
unzip traffic_production_system_weather_ready.zip
cd traffic_production_system_weather_ready
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

Open `http://127.0.0.1:5000`

## Project structure
- `app.py` — Flask backend and prediction API
- `templates/index.html` — dashboard UI
- `static/styles.css` — styling
- `static/app.js` — charts + animation
- `models/traffic_model.joblib` — trained model
- `data/*.json` — metrics and dashboard data
- `WEATHER_DATASET.md` — recommended Kaggle weather dataset and integration notes

