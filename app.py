from flask import Flask, render_template, request, jsonify
import json, math, os
from pathlib import Path
import numpy as np
import pandas as pd
import joblib

app = Flask(__name__)
ROOT = Path(__file__).resolve().parent
DATA = ROOT / 'data'
MODELS = ROOT / 'models'
pack = joblib.load(MODELS / 'traffic_model.joblib')
model = pack['model']
FEATURES = pack['features']
with open(DATA / 'metrics.json') as f:
    METRICS = json.load(f)
with open(DATA / 'recent_state.json') as f:
    RECENT_STATE = json.load(f)
with open(DATA / 'analytics.json') as f:
    ANALYTICS = json.load(f)

DAY_MAP = {
    'Monday':0,'Tuesday':1,'Wednesday':2,'Thursday':3,'Friday':4,'Saturday':5,'Sunday':6
}

WEATHER_RULES = {
    'Clear': 1.00,
    'Cloudy': 1.03,
    'Rain': 1.10,
    'Storm': 1.18,
    'Fog': 1.08,
}


def next_date_for_weekday(last_dt, target_weekday, target_hour):
    candidate = (last_dt + pd.Timedelta(hours=1)).normalize() + pd.Timedelta(hours=target_hour)
    while candidate.weekday() != target_weekday or candidate <= last_dt:
        candidate += pd.Timedelta(days=1)
        candidate = candidate.normalize() + pd.Timedelta(hours=target_hour)
    return candidate


def build_feature_row(junction, dt, history_vals):
    arr = list(history_vals)
    lag_1 = arr[-1]
    lag_24 = arr[-24] if len(arr) >= 24 else np.mean(arr)
    lag_168 = arr[-168] if len(arr) >= 168 else np.mean(arr)
    last3 = arr[-3:] if len(arr) >= 3 else arr
    last24 = arr[-24:] if len(arr) >= 24 else arr
    row = {
        'Junction': int(junction),
        'hour': int(dt.hour),
        'dayofweek': int(dt.weekday()),
        'month': int(dt.month),
        'day': int(dt.day),
        'weekofyear': int(dt.isocalendar().week),
        'is_weekend': int(dt.weekday() >= 5),
        'sin_hour': math.sin(2*math.pi*dt.hour/24),
        'cos_hour': math.cos(2*math.pi*dt.hour/24),
        'sin_dow': math.sin(2*math.pi*dt.weekday()/7),
        'cos_dow': math.cos(2*math.pi*dt.weekday()/7),
        'lag_1': float(lag_1),
        'lag_24': float(lag_24),
        'lag_168': float(lag_168),
        'roll_mean_3': float(np.mean(last3)),
        'roll_std_3': float(np.std(last3, ddof=0)),
        'roll_mean_24': float(np.mean(last24)),
        'roll_std_24': float(np.std(last24, ddof=0)),
    }
    return pd.DataFrame([row])[FEATURES]


def weather_multiplier(weather, rain_intensity, visibility_km, event_pressure):
    mult = WEATHER_RULES.get(weather, 1.0)
    mult *= 1 + (max(0, min(rain_intensity, 100)) / 100) * 0.20
    mult *= 1 + max(0, (10 - max(visibility_km, 0.5))) / 10 * 0.08
    mult *= 1 + max(0, min(event_pressure, 100)) / 100 * 0.25
    return mult


def predict_scenario(junction, day_name, hour, weather, rain_intensity, visibility_km, event_pressure):
    state = RECENT_STATE[str(junction)]
    hist = [x['Vehicles'] for x in state['history']]
    last_dt = pd.Timestamp(state['last_datetime'])
    target_dt = next_date_for_weekday(last_dt, DAY_MAP[day_name], int(hour))

    # Recursively advance hour by hour until target time
    current_dt = last_dt
    buffer = hist.copy()
    while current_dt < target_dt:
        current_dt = current_dt + pd.Timedelta(hours=1)
        row = build_feature_row(junction, current_dt, buffer)
        yhat = float(model.predict(row)[0])
        buffer.append(max(0, yhat))
        if len(buffer) > 400:
            buffer = buffer[-400:]

    base_pred = buffer[-1]
    wm = weather_multiplier(weather, float(rain_intensity), float(visibility_km), float(event_pressure))
    adjusted = max(0, base_pred * wm)
    capacity = max(state['max'] * 1.15, 1)
    congestion = min(100, round(adjusted / capacity * 100, 1))
    flow_speed = max(18, round(72 - congestion * 0.45, 1))

    return {
        'junction': int(junction),
        'day': day_name,
        'hour': int(hour),
        'target_datetime': str(target_dt),
        'base_prediction': round(base_pred, 2),
        'adjusted_prediction': round(adjusted, 2),
        'weather_multiplier': round(wm, 3),
        'congestion_index': congestion,
        'estimated_speed_kph': flow_speed,
        'traffic_state': (
            'Light' if congestion < 35 else
            'Moderate' if congestion < 60 else
            'Heavy' if congestion < 80 else 'Severe'
        )
    }


def forecast_next_24h(junction, weather='Clear', rain_intensity=0, visibility_km=10, event_pressure=0):
    state = RECENT_STATE[str(junction)]
    hist = [x['Vehicles'] for x in state['history']]
    current_dt = pd.Timestamp(state['last_datetime'])
    buffer = hist.copy()
    out = []
    for _ in range(24):
        current_dt = current_dt + pd.Timedelta(hours=1)
        row = build_feature_row(junction, current_dt, buffer)
        yhat = float(model.predict(row)[0])
        adjusted = yhat * weather_multiplier(weather, float(rain_intensity), float(visibility_km), float(event_pressure))
        out.append({'DateTime': str(current_dt), 'Vehicles': round(max(0, adjusted), 2)})
        buffer.append(max(0, yhat))
        if len(buffer) > 400:
            buffer = buffer[-400:]
    return out


@app.route('/')
def index():
    return render_template('index.html', metrics=METRICS)


@app.route('/api/analytics')
def api_analytics():
    return jsonify({'metrics': METRICS, 'charts': ANALYTICS})


@app.route('/api/predict', methods=['POST'])
def api_predict():
    payload = request.get_json(force=True)
    result = predict_scenario(
        int(payload.get('junction', 1)),
        payload.get('day', 'Monday'),
        int(payload.get('hour', 8)),
        payload.get('weather', 'Clear'),
        float(payload.get('rain_intensity', 0)),
        float(payload.get('visibility_km', 10)),
        float(payload.get('event_pressure', 0)),
    )
    result['forecast_24h'] = forecast_next_24h(
        int(payload.get('junction', 1)),
        payload.get('weather', 'Clear'),
        float(payload.get('rain_intensity', 0)),
        float(payload.get('visibility_km', 10)),
        float(payload.get('event_pressure', 0)),
    )
    return jsonify(result)


if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5000, debug=True)
