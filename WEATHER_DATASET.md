# Recommended Kaggle Weather Dataset

Recommended source:
- Historical Hourly Weather Data 2012–2017 (Kaggle)

Why this dataset fits this project:
- It is hourly, which matches the time granularity used by the traffic predictor.
- It includes practical weather variables such as temperature, humidity, pressure, wind speed, and weather description.
- It is suitable for feature engineering and joining against hourly traffic timestamps.

Suggested integration workflow:
1. Download the dataset from Kaggle.
2. Place the extracted CSV files inside `data/external_weather/`.
3. Normalize timestamps to the same timezone as the traffic dataset.
4. Aggregate or filter to the target city/station.
5. Join traffic rows to weather rows on timestamp.
6. Add the merged columns to model training.
7. Retrain the regression model and refresh dashboard analytics.

Example features to engineer:
- temperature
- humidity
- pressure
- wind_speed
- precipitation proxy
- weather condition category
- low visibility flag
- storm flag

Suggested folder:
- `data/external_weather/`

Notes:
- If you want city-specific weather, replace the generic hourly dataset with one that matches your target city more closely.
- For live deployment, use the same schema and feed current observations into `/api/predict`.
