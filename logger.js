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

async function fetchClosedCandles(granularitySec, bucketMs, keepCount = 12) {
  const url = `https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=${granularitySec}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'btc-5m-logger/1.0' }
  });
  if (!res.ok) throw new Error(`Coinbase ${granularitySec}s HTTP ${res.status}`);

  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error('Unexpected Coinbase candle response');

  const nowMs = Date.now();

  // Coinbase returns [timeSec, low, high, open, close, volume] (usually newest first)
  return rows
    .map((c) => {
      const openTime = Number(c[0]) * 1000;
      const closeTime = openTime + bucketMs - 1;
      const open = Number(c[3]);
      const close = Number(c[4]);
      return {
        openTime,
        closeTime,
        open,
        high: Number(c[2]),
        low: Number(c[1]),
        close,
        volume: Number(c[5]),
        direction: close >= open ? 'UP' : 'DOWN',
        delta: Number((close - open).toFixed(2)),
        timeUTC:
          new Date(openTime).toISOString().slice(11, 16) +
          '-' +
          new Date(openTime + bucketMs).toISOString().slice(11, 16) +
          ' UTC'
      };
    })
    // Keep only fully closed candles
    .filter((c) => c.closeTime < nowMs)
    .sort((a, b) => a.openTime - b.openTime)
    .slice(-keepCount);
}

async function main() {
  const history = loadHistory();

  const configs = [
    ['m5', 300, 5 * 60 * 1000],
    ['m15', 900, 15 * 60 * 1000]
  ];

  for (const [key, granularity, bucketMs] of configs) {
    const existingTimes = new Set(history[key].map((r) => r.openTime));
    const candles = await fetchClosedCandles(granularity, bucketMs, 12);

    let added = 0;
    for (const c of candles) {
      if (!existingTimes.has(c.openTime)) {
        history[key].push(c);
        added++;
      }
    }

    history[key].sort((a, b) => a.openTime - b.openTime);
    if (history[key].length > 500) {
      history[key] = history[key].slice(-500);
    }
    console.log(`${key}: added ${added} new closed windows (total: ${history[key].length})`);
  }

  history.lastUpdated = new Date().toISOString();
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(history, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
