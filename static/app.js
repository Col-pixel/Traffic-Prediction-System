
const state = {
  analytics: null,
  currentPrediction: null,
  cars: [],
  roadDensity: 0.35,
  speedFactor: 1.5,
};

async function fetchAnalytics() {
  const res = await fetch('/api/analytics');
  state.analytics = await res.json();
  renderCharts();
}

function values() {
  return {
    junction: Number(document.getElementById('junction').value),
    day: document.getElementById('day').value,
    hour: Number(document.getElementById('hour').value),
    weather: document.getElementById('weather').value,
    rain_intensity: Number(document.getElementById('rain_intensity').value),
    visibility_km: Number(document.getElementById('visibility_km').value),
    event_pressure: Number(document.getElementById('event_pressure').value),
  };
}

async function runPrediction() {
  const res = await fetch('/api/predict', {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(values())
  });
  const data = await res.json();
  state.currentPrediction = data;
  updatePredictionUI(data);
  renderForecast(data.forecast_24h);
  updateSimulation(data);
}

function updatePredictionUI(data) {
  document.getElementById('predVehicles').textContent = data.adjusted_prediction.toFixed(1);
  document.getElementById('trafficState').textContent = data.traffic_state;
  document.getElementById('speedKph').textContent = `${data.estimated_speed_kph} kph`;
  document.getElementById('congestionIndex').textContent = `${data.congestion_index}% congestion`;
  document.getElementById('targetSlot').textContent = data.target_datetime.replace('T', ' ').slice(0,16);
}

function groupBy(arr, key) {
  return arr.reduce((acc, item) => {
    const k = item[key];
    (acc[k] = acc[k] || []).push(item);
    return acc;
  }, {});
}

function baseLayout(title='') {
  return {
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    margin: {l: 40, r: 20, t: 20, b: 40},
    font: {color: '#d8e6ff', family: 'Inter, sans-serif'},
    xaxis: {gridcolor: 'rgba(255,255,255,0.08)'},
    yaxis: {gridcolor: 'rgba(255,255,255,0.08)'},
    showlegend: true,
    title,
  };
}

function renderCharts() {
  const charts = state.analytics.charts;

  const hourlyGroups = groupBy(charts.hourly_by_junction, 'Junction');
  Plotly.newPlot('hourlyChart', Object.entries(hourlyGroups).map(([junction, rows]) => ({
    x: rows.map(r => r.hour), y: rows.map(r => r.Vehicles), mode: 'lines', name: `J${junction}`
  })), baseLayout());

  const weekdayOrder = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const weekdayGroups = groupBy(charts.weekday_by_junction, 'Junction');
  Plotly.newPlot('weekdayChart', Object.entries(weekdayGroups).map(([junction, rows]) => ({
    x: weekdayOrder, y: weekdayOrder.map(d => (rows.find(r => r.weekday === d) || {}).Vehicles || 0), type: 'bar', name: `J${junction}`
  })), {...baseLayout(), barmode: 'group'});

  const monthlyGroups = groupBy(charts.monthly_trend, 'Junction');
  Plotly.newPlot('monthlyChart', Object.entries(monthlyGroups).map(([junction, rows]) => ({
    x: rows.map(r => r.month), y: rows.map(r => r.Vehicles), mode: 'lines+markers', name: `J${junction}`
  })), baseLayout());

  const heatRows = charts.heatmap;
  const days = weekdayOrder;
  const hours = [...Array(24).keys()];
  const z = days.map(day => hours.map(hour => {
    const row = heatRows.find(r => r.weekday === day && r.hour === hour);
    return row ? row.Vehicles : 0;
  }));
  Plotly.newPlot('heatmapChart', [{x: hours, y: days, z, type: 'heatmap'}], baseLayout());

  const val = charts.validation.slice(-180);
  Plotly.newPlot('validationChart', [
    {x: val.map(r => r.DateTime), y: val.map(r => r.Vehicles), mode: 'lines', name: 'Actual'},
    {x: val.map(r => r.DateTime), y: val.map(r => r.Predicted), mode: 'lines', name: 'Predicted'},
  ], baseLayout());

  Plotly.newPlot('shareChart', [{
    labels: charts.junction_share.map(r => `Junction ${r.Junction}`),
    values: charts.junction_share.map(r => r.Vehicles), type: 'pie', hole: 0.5
  }], {...baseLayout(), margin: {l: 10, r: 10, t: 20, b: 20}});
}

function renderForecast(forecast) {
  Plotly.newPlot('forecastChart', [{
    x: forecast.map(r => r.DateTime),
    y: forecast.map(r => r.Vehicles),
    mode: 'lines+markers',
    fill: 'tozeroy',
    name: 'Forecast'
  }], baseLayout());
}

function initSimulation() {
  const canvas = document.getElementById('trafficCanvas');
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = 300 * dpr;
  ctx.scale(dpr, dpr);

  for (let i = 0; i < 28; i++) {
    state.cars.push(makeCar(rect.width, 300, i * 32));
  }

  function loop() {
    drawScene(ctx, rect.width, 300);
    requestAnimationFrame(loop);
  }
  loop();
}

function makeCar(width, height, offset=0) {
  const lane = Math.floor(Math.random() * 3);
  return {
    x: Math.random() * width - offset,
    lane,
    speed: 1 + Math.random() * 2,
    w: 34 + Math.random() * 18,
    h: 16,
    color: ['#38bdf8','#8b5cf6','#fb7185','#22c55e','#f59e0b'][Math.floor(Math.random()*5)],
  };
}

function updateSimulation(prediction) {
  state.roadDensity = Math.min(0.95, Math.max(0.22, prediction.congestion_index / 100));
  state.speedFactor = Math.max(0.35, prediction.estimated_speed_kph / 50);
}

function drawScene(ctx, width, height) {
  ctx.clearRect(0,0,width,height);
  // sky glow
  const sky = ctx.createLinearGradient(0,0,0,height);
  sky.addColorStop(0, '#132a4d');
  sky.addColorStop(1, '#0b1422');
  ctx.fillStyle = sky;
  ctx.fillRect(0,0,width,height);

  // road
  ctx.fillStyle = '#1b2330';
  ctx.fillRect(0, 80, width, 160);
  ctx.fillStyle = '#2c3748';
  ctx.fillRect(0, 120, width, 2);
  ctx.fillRect(0, 170, width, 2);
  // lane dashes
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2;
  [130, 190].forEach(y => {
    for (let x = 0; x < width; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x+18, y); ctx.stroke();
    }
  });

  // roadside panels
  for (let i = 0; i < width; i += 140) {
    ctx.fillStyle = '#0f1d32';
    ctx.fillRect(i, 40, 60, 24);
    ctx.fillRect(i+70, 250, 48, 20);
  }

  const desiredCars = Math.floor(10 + state.roadDensity * 28);
  while (state.cars.length < desiredCars) state.cars.push(makeCar(width, height, width + Math.random()*200));
  while (state.cars.length > desiredCars) state.cars.pop();

  state.cars.forEach((car, idx) => {
    const laneY = [98, 148, 198][car.lane];
    car.x += (car.speed * state.speedFactor) * (car.lane === 0 ? 0.95 : car.lane === 1 ? 1.05 : 1.12);
    if (car.x > width + 120) {
      car.x = -80 - Math.random() * 200;
      car.lane = Math.floor(Math.random() * 3);
    }
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(car.x + 2, laneY + 12, car.w, 6);
    // body
    ctx.fillStyle = car.color;
    roundRect(ctx, car.x, laneY, car.w, car.h, 5, true);
    // top
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    roundRect(ctx, car.x + 6, laneY + 3, car.w * 0.45, car.h * 0.55, 4, true);
    // lights
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(car.x + car.w - 2, laneY + 4, 2, 3);
    ctx.fillRect(car.x + car.w - 2, laneY + 10, 2, 3);
  });

  // status text
  ctx.fillStyle = '#e6f1ff';
  ctx.font = '700 16px Inter';
  const p = state.currentPrediction;
  const line = p ? `Scenario: ${p.traffic_state} | ${p.adjusted_prediction.toFixed(1)} veh/hr | ${p.estimated_speed_kph} kph` : 'Run a prediction to simulate traffic flow';
  ctx.fillText(line, 18, 28);
}

function roundRect(ctx, x, y, w, h, r, fill) {
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.arcTo(x+w, y, x+w, y+h, r);
  ctx.arcTo(x+w, y+h, x, y+h, r);
  ctx.arcTo(x, y+h, x, y, r);
  ctx.arcTo(x, y, x+w, y, r);
  ctx.closePath();
  if (fill) ctx.fill();
}

document.getElementById('predictBtn').addEventListener('click', runPrediction);
window.addEventListener('resize', () => location.reload());

fetchAnalytics().then(() => {
  initSimulation();
  runPrediction();
});
