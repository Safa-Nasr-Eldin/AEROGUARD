# Build a standalone explorer. R fits models and precomputes all displayed predictions.
source("phase1_fd001.R")
invisible(capture.output(audit <- audit_fd001()))
train <- audit$train
telemetry <- audit$test[order(audit$test$engine_id, audit$test$cycle), ]
age <- lm(rul ~ cycle, data = train)
expanded <- lm(rul ~ cycle + sensor_3 + sensor_11 + sensor_4, data = train)
rows <- data.frame(telemetry[c("engine_id", "cycle", "sensor_3", "sensor_11", "sensor_4")],
                   baseline = round(pmax(predict(age, telemetry), 0), 1),
                   model = round(pmax(predict(expanded, telemetry), 0), 1))
stopifnot(nrow(rows) == 13096, all(is.finite(as.matrix(rows))))
series <- vapply(split(rows[-1], rows$engine_id), function(engine) {
  values <- apply(engine, 1, function(row) {
    paste0("[", paste(format(row, trim = TRUE, scientific = FALSE, decimal.mark = "."),
                      collapse = ","), "]")
  })
  paste0("[", paste(values, collapse = ","), "]")
}, character(1))
stopifnot(identical(names(series), as.character(1:100)))

endpoint_rul <- audit$endpoints$rul[match(1:100, audit$endpoints$engine_id)]
stopifnot(length(endpoint_rul) == 100, all(is.finite(endpoint_rul)))

writeLines(c(
'<!doctype html><html lang="en"><head><meta charset="utf-8">',
'<meta name="viewport" content="width=device-width, initial-scale=1">',
'<title>AEROGUARD | Engine Explorer</title>',
'<style>
:root{color-scheme:dark;font:16px system-ui;color:#f1f5f3;background:#11191a}
*{box-sizing:border-box}body{margin:0}main{max-width:1000px;margin:auto;padding:clamp(20px,5vw,64px)}
header{border-bottom:1px solid #455651;padding-bottom:24px;margin-bottom:24px}
.brand{letter-spacing:.19em;color:#9ee0be;font-size:.8rem;font-weight:700}
h1{font-size:clamp(2rem,6vw,4rem);line-height:1;margin:.35em 0}
p{color:#b8c9c1;line-height:1.55}.controls,.scores{display:flex;gap:24px;flex-wrap:wrap;align-items:end}
label{display:grid;gap:8px}select,input{font:inherit;accent-color:#9ee0be}select{padding:8px;background:#1b2928}
input{width:min(60vw,320px)}.scores{margin:24px 0;border-block:1px solid #455651;padding:18px 0}
.scores output{display:block;font-size:2rem;font-weight:650;color:#9ee0be}canvas{display:block;width:100%;height:260px}
</style></head><body><main>
<header><div class="brand">AEROGUARD</div><h1>Engine Explorer</h1>
<p>Explore simulated FD001 test engines and compare two RUL predictions at the same observed cycle.</p></header>
<div class="controls">
<label>Test engine<select id="engine"></select></label>
<label>Operating cycle <output id="cycleValue"></output><input type="range" id="cycle" min="1" aria-label="Operating cycle"></label>
</div>
<div class="scores" aria-live="polite">
<div>Age-only estimate<output id="baseline"></output></div>
<div>Age + sensors estimate<output id="expanded"></output></div>
<div id="endpoint" hidden>Official endpoint RUL<output id="actual"></output></div>
</div>
<p id="endpointNote">Move to the last observed cycle to compare with the official RUL.</p>
<label>Sensor trace<select id="sensor"><option value="1">Sensor 3</option><option value="2">Sensor 11</option><option value="3">Sensor 4</option></select></label>
<p id="reading"></p><canvas id="chart" role="img" aria-label="Selected sensor readings by operating cycle"></canvas>
<p>The vertical marker shows the selected cycle. Estimates are in operating cycles. In the official endpoint evaluation, the expanded model overestimated RUL by 21.47 cycles on average for engines with 50 or fewer cycles remaining.</p>
</main><script>',
paste0('const engines = [', paste(series, collapse = ",\n"), '];'),
paste0("const endpointActual = [", paste(endpoint_rul, collapse = ","), "];"),
'const byId = id => document.getElementById(id);
const engine = byId("engine"), cycle = byId("cycle"), sensor = byId("sensor"), chart = byId("chart");
engines.forEach((_, index) => engine.add(new Option("Engine " + (index + 1), index)));
function render() {
  const rows = engines[Number(engine.value)];
  const index = Number(cycle.value) - 1;
  const row = rows[index];
  const column = Number(sensor.value);
  byId("cycleValue").textContent = row[0] + " / " + rows.length;
  byId("baseline").textContent = row[4].toFixed(1) + " cycles";
  byId("expanded").textContent = row[5].toFixed(1) + " cycles";
  const atEndpoint = index === rows.length - 1;
  byId("endpoint").hidden = !atEndpoint;
  byId("endpointNote").hidden = atEndpoint;
  byId("actual").textContent = atEndpoint ? endpointActual[Number(engine.value)] + " cycles" : "";
  byId("reading").textContent = sensor.selectedOptions[0].text + " at cycle " + row[0] + ": " + row[column];
  const width = chart.clientWidth, height = chart.clientHeight, dpr = window.devicePixelRatio || 1;
  chart.width = width * dpr;
  chart.height = height * dpr;
  const context = chart.getContext("2d");
  context.scale(dpr, dpr);
  const values = rows.map(record => record[column]);
  const minimum = Math.min(...values), maximum = Math.max(...values);
  const x = i => 52 + i * (width - 66) / (rows.length - 1);
  const y = value => height - 33 - (value - minimum) * (height - 55) / (maximum - minimum || 1);
  context.font = "12px system-ui";
  context.fillStyle = "#b8c9c1";
  context.fillText(maximum.toFixed(2), 0, 20);
  context.fillText(minimum.toFixed(2), 0, height - 32);
  context.fillText("1", x(0), height - 12);
  context.textAlign = "right";
  context.fillText(String(rows.length), x(rows.length - 1), height - 12);
  context.beginPath();
  context.strokeStyle = "#9ee0be";
  values.forEach((value, i) => i === 0 ? context.moveTo(x(i), y(value)) : context.lineTo(x(i), y(value)));
  context.stroke();
  context.beginPath();
  context.strokeStyle = "#f5b981";
  context.moveTo(x(index), 12);
  context.lineTo(x(index), height - 30);
  context.stroke();
}
function selectEngine() {
  cycle.max = engines[Number(engine.value)].length;
  cycle.value = cycle.max;
  render();
}
engine.addEventListener("change", selectEngine);
cycle.addEventListener("input", render);
sensor.addEventListener("change", render);
window.addEventListener("resize", render);
selectEngine();</script></body></html>'
), "engine_explorer.html", useBytes = TRUE)

