const fs = require('fs');

const HISTORY_FILE = 'history.json';

function loadHistory() {
  if (!fs.existsSync(HISTORY_FILE)) return { m5: [], m15: [] };
  try {
    return JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
  } catch {
    return { m5: [], m15: [] };
  }
}

async function fetchClosedCandles(interval, limit = 10) {
  const url = `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=${interval}&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Binance ${interval} error: ${res.status}`);
  const data = await res.json();
  // Drop the last item because it is the still-open candle
  return data.slice(0, -1).map((c) => ({
    openTime: c[0],
    closeTime: c[6],
    open: parseFloat(c[1]),
    high: parseFloat(c[2]),
    low: parseFloat(c[3]),
    close: parseFloat(c[4]),
    volume: parseFloat(c[5]),
    direction: parseFloat(c[4]) >= parseFloat(c[1]) ? 'UP' : 'DOWN',
    delta: Number((parseFloat(c[4]) - parseFloat(c[1])).toFixed(2)),
    timeUTC: new Date(c[0]).toISOString().slice(11, 16) + '-' + new Date(c[6] + 1).toISOString().slice(11, 16) + ' UTC'
  }));
}

async function main() {
  const history = loadHistory();

  for (const [key, interval] of [['m5', '5m'], ['m15', '15m']]) {
    const existingTimes = new Set(history[key].map((r) => r.openTime));
    const candles = await fetchClosedCandles(interval, 12);

    let added = 0;
    for (const c of candles) {
      if (!existingTimes.has(c.openTime)) {
        history[key].push(c);
        added++;
      }
    }

    // Keep newest 500 windows sorted oldest -> newest
    history[key].sort((a, b) => a.openTime - b.openTime);
    if (history[key].length > 500) {
      history[key] = history[key].slice(-500);
    }
    console.log(`${interval}: added ${added} new closed windows (total: ${history[key].length})`);
  }

  history.lastUpdated = new Date().toISOString();
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(history, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
