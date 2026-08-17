/**
 * Retail Analytics Platform — Backend Server
 * Features: Express REST API + WebSocket Real-Time + Alert Engine + RBAC
 */

const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Root → login page
app.get('/', (req, res) => res.redirect('/login.html'));

// ─────────────────────────────────────────────
// USER ROLES & AUTH
// ─────────────────────────────────────────────
const USERS = {
  'admin':        { password: 'admin123', role: 'admin',    name: 'Alex CEO',        regionFilter: null },
  'manager_us':   { password: 'pass123',  role: 'regional', name: 'Sarah (US Mgr)',  regionFilter: [1, 2] },  // USA + Canada
  'manager_emea': { password: 'pass123',  role: 'regional', name: 'James (EMEA Mgr)',regionFilter: [3, 4] },  // UK + Germany
  'manager_apac': { password: 'pass123',  role: 'regional', name: 'Priya (APAC Mgr)',regionFilter: [5] }      // Australia
};

// Active sessions: token -> username
const sessions = {};
function generateToken() {
  return Math.random().toString(36).substr(2) + Date.now().toString(36);
}

// ─────────────────────────────────────────────
// IN-MEMORY DATA STORE
// ─────────────────────────────────────────────
const Store = {
  sales: [], products: {}, customers: {}, regions: {}, dates: {},
  liveSalesAccumulator: 0,  // tracks today's simulated revenue
  productSpikes: {}         // tracks product spike detection
};

// Simple CSV parser
function parseCSV(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.trim().split('\n');
  const headers = lines[0].split(',').map(h => h.trim());
  return lines.slice(1).map(line => {
    const vals = line.split(',');
    const obj = {};
    headers.forEach((h, i) => {
      const v = (vals[i] || '').trim();
      obj[h] = isNaN(v) || v === '' ? v : parseFloat(v);
    });
    return obj;
  });
}

function loadData() {
  console.log('📂 Loading dataset...');
  const dir = path.join(__dirname, 'PowerBI_Retail_Dataset');

  const sales = parseCSV(path.join(dir, 'Fact_Sales.csv'));
  sales.forEach(r => { if (r.SalesKey) Store.sales.push(r); });

  parseCSV(path.join(dir, 'Dim_Product.csv')).forEach(r  => { Store.products[r.ProductKey]  = r; });
  parseCSV(path.join(dir, 'Dim_Customer.csv')).forEach(r => { Store.customers[r.CustomerKey] = r; });
  parseCSV(path.join(dir, 'Dim_Region.csv')).forEach(r   => { Store.regions[r.RegionKey]     = r; });
  parseCSV(path.join(dir, 'Dim_Date.csv')).forEach(r     => { Store.dates[r.DateKey]          = r; });

  console.log(`✅ Loaded ${Store.sales.length} sales, ${Object.keys(Store.products).length} products`);
}

// ─────────────────────────────────────────────
// REST API
// ─────────────────────────────────────────────

// POST /api/login
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const user = USERS[username];
  if (!user || user.password !== password) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const token = generateToken();
  sessions[token] = username;
  res.json({
    token,
    name: user.name,
    role: user.role,
    regionFilter: user.regionFilter
  });
});

// Auth middleware
function authMiddleware(req, res, next) {
  const token = req.headers['authorization'] || req.query.token;
  if (!token || !sessions[token]) return res.status(401).json({ error: 'Unauthorized' });
  req.username = sessions[token];
  req.user = USERS[req.username];
  next();
}

// GET /api/data — returns aggregated analytics data filtered by role + query params
app.get('/api/data', authMiddleware, (req, res) => {
  const { period } = req.query; // 'all', '7d', '30d', '90d'
  const user = req.user;

  // Filter by role's allowed regions
  let filtered = Store.sales.filter(s => {
    if (user.regionFilter && !user.regionFilter.includes(s.RegionKey)) return false;
    return true;
  });

  // Filter by date period
  const today = new Date();
  if (period && period !== 'all') {
    const days = parseInt(period);
    filtered = filtered.filter(s => {
      const d = Store.dates[s.DateKey];
      if (!d) return false;
      const saleDate = new Date(d.Date);
      const diff = (today - saleDate) / (1000 * 60 * 60 * 24);
      return diff <= days;
    });
  }

  // Aggregate
  let totalSales = 0, totalProfit = 0, totalOrders = filtered.length;
  const monthly = {}, segments = {}, products = {}, categories = {}, regions = {};

  filtered.forEach(s => {
    totalSales += s.SalesAmount;
    totalProfit += s.ProfitAmount;

    const d = Store.dates[s.DateKey];
    const mKey = d ? `${d.Year}-${String(d.MonthNo).padStart(2, '0')}` : 'Unknown';
    if (!monthly[mKey]) monthly[mKey] = { sales: 0, profit: 0 };
    monthly[mKey].sales  += s.SalesAmount;
    monthly[mKey].profit += s.ProfitAmount;

    const cust = Store.customers[s.CustomerKey];
    const seg  = cust ? cust.Segment : 'Unknown';
    segments[seg] = (segments[seg] || 0) + s.SalesAmount;

    const prod = Store.products[s.ProductKey];
    if (prod) {
      products[prod.ProductName] = (products[prod.ProductName] || 0) + s.SalesAmount;
      if (!categories[prod.Category]) categories[prod.Category] = { sales: 0, profit: 0 };
      categories[prod.Category].sales  += s.SalesAmount;
      categories[prod.Category].profit += s.ProfitAmount;
    }

    const reg = Store.regions[s.RegionKey];
    if (reg) {
      regions[reg.Country] = (regions[reg.Country] || 0) + s.SalesAmount;
    }
  });

  // Top 5 products
  const top5 = Object.entries(products).sort((a, b) => b[1] - a[1]).slice(0, 5);

  res.json({
    kpis: {
      totalSales: Math.round(totalSales),
      totalProfit: Math.round(totalProfit),
      totalOrders,
      profitMargin: totalSales > 0 ? parseFloat(((totalProfit / totalSales) * 100).toFixed(1)) : 0
    },
    monthly: Object.entries(monthly).sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => ({
      label: k, sales: Math.round(v.sales), profit: Math.round(v.profit)
    })),
    segments: Object.entries(segments).map(([k, v]) => ({ label: k, value: Math.round(v) })),
    top5Products: top5.map(([k, v]) => ({ label: k, value: Math.round(v) })),
    categories: Object.entries(categories).sort((a, b) => b[1].sales - a[1].sales).map(([k, v]) => ({
      name: k,
      sales: Math.round(v.sales),
      profit: Math.round(v.profit),
      margin: v.sales > 0 ? parseFloat(((v.profit / v.sales) * 100).toFixed(1)) : 0
    })),
    regionMap: Object.entries(regions).map(([k, v]) => ({ country: k, sales: Math.round(v) }))
  });
});

// GET /api/export — CSV download
app.get('/api/export', authMiddleware, (req, res) => {
  const user = req.user;
  let filtered = Store.sales.filter(s => {
    if (user.regionFilter && !user.regionFilter.includes(s.RegionKey)) return false;
    return true;
  });

  const rows = [['OrderID', 'Date', 'Product', 'Category', 'Customer', 'Region', 'Qty', 'Sales', 'Profit']];
  filtered.slice(0, 1000).forEach(s => {
    const d    = Store.dates[s.DateKey];
    const prod = Store.products[s.ProductKey];
    const cust = Store.customers[s.CustomerKey];
    const reg  = Store.regions[s.RegionKey];
    rows.push([
      s.SalesKey,
      d    ? d.Date              : '',
      prod ? prod.ProductName    : '',
      prod ? prod.Category       : '',
      cust ? cust.CustomerFullName : '',
      reg  ? reg.Country         : '',
      s.OrderQuantity, s.SalesAmount, s.ProfitAmount
    ]);
  });

  const csv = rows.map(r => r.join(',')).join('\n');
  res.setHeader('Content-Disposition', 'attachment; filename="retail_export.csv"');
  res.setHeader('Content-Type', 'text/csv');
  res.send(csv);
});

// ─────────────────────────────────────────────
// WEBSOCKET — REAL-TIME BROADCAST ENGINE
// ─────────────────────────────────────────────
const REGION_TARGETS = { 1: 15000, 2: 12000, 3: 18000, 4: 14000, 5: 10000 };
const dailyRevenue = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
const productSales10m = {}; // product sales last 10 mins for spike detection

function broadcast(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) client.send(msg);
  });
}

function simulateLiveSale() {
  const s = Store.sales[Math.floor(Math.random() * Store.sales.length)];
  if (!s) return;

  const prod = Store.products[s.ProductKey];
  const cust = Store.customers[s.CustomerKey];
  const reg  = Store.regions[s.RegionKey];
  if (!prod || !cust || !reg) return;

  // Accumulate daily revenue
  dailyRevenue[s.RegionKey] = (dailyRevenue[s.RegionKey] || 0) + s.SalesAmount;

  // Spike detection (track product sales in last 10 mins)
  const now = Date.now();
  if (!productSales10m[s.ProductKey]) productSales10m[s.ProductKey] = [];
  productSales10m[s.ProductKey] = productSales10m[s.ProductKey].filter(t => now - t.time < 600000);
  productSales10m[s.ProductKey].push({ time: now, amount: s.SalesAmount });

  // Broadcast the new sale
  broadcast({
    type: 'NEW_SALE',
    data: {
      orderId:      s.SalesKey,
      product:      prod.ProductName,
      category:     prod.Category,
      customer:     cust.CustomerFullName,
      segment:      cust.Segment,
      country:      reg.Country,
      regionKey:    s.RegionKey,
      qty:          s.OrderQuantity,
      salesAmount:  s.SalesAmount,
      profit:       s.ProfitAmount,
      timestamp:    new Date().toISOString()
    }
  });

  // Check & send alerts
  checkAlerts(s, prod, reg);
}

const sentAlerts = new Set();
function checkAlerts(s, prod, reg) {
  const alerts = [];

  // 1. Revenue milestone alert (every 100k)
  const totalToday = Object.values(dailyRevenue).reduce((a, b) => a + b, 0);
  const milestone = Math.floor(totalToday / 100000) * 100000;
  if (milestone > 0 && !sentAlerts.has(`milestone_${milestone}`)) {
    sentAlerts.add(`milestone_${milestone}`);
    alerts.push({ type: 'milestone', icon: '🎉', message: `Revenue milestone hit! Total today crossed $${(milestone/1000).toFixed(0)}K!`, severity: 'success' });
  }

  // 2. Region target alert (when a region crosses 80% of target)
  const target = REGION_TARGETS[s.RegionKey];
  const regionRev = dailyRevenue[s.RegionKey];
  const alertKey = `region_${s.RegionKey}_80`;
  if (regionRev >= target * 0.8 && !sentAlerts.has(alertKey)) {
    sentAlerts.add(alertKey);
    alerts.push({ type: 'target', icon: '📊', message: `${reg.Country} is at 80% of daily target! $${Math.round(regionRev).toLocaleString()} / $${target.toLocaleString()}`, severity: 'warning' });
  }

  // 3. Product spike alert (if product has >10 sales in 10 min)
  const recentSales = productSales10m[s.ProductKey] || [];
  const spikeKey = `spike_${s.ProductKey}_${Math.floor(Date.now() / 600000)}`;
  if (recentSales.length >= 8 && !sentAlerts.has(spikeKey)) {
    sentAlerts.add(spikeKey);
    alerts.push({ type: 'spike', icon: '🔥', message: `Demand spike! "${prod.ProductName}" has ${recentSales.length} orders in last 10 mins. Check stock levels!`, severity: 'danger' });
  }

  alerts.forEach(a => broadcast({ type: 'ALERT', data: a }));
}

// Broadcast a new sale every 3 seconds
setInterval(simulateLiveSale, 3000);

// Send target progress updates every 15 seconds
setInterval(() => {
  const progress = Object.entries(REGION_TARGETS).map(([rKey, target]) => ({
    regionKey: parseInt(rKey),
    country:   Store.regions[rKey] ? Store.regions[rKey].Country : '',
    revenue:   Math.round(dailyRevenue[rKey] || 0),
    target,
    pct:       parseFloat(Math.min(((dailyRevenue[rKey] || 0) / target) * 100, 100).toFixed(1))
  }));
  broadcast({ type: 'TARGET_UPDATE', data: progress });
}, 15000);

wss.on('connection', (ws) => {
  console.log('🔌 Client connected via WebSocket');
  // Send initial target state on connect
  const progress = Object.entries(REGION_TARGETS).map(([rKey, target]) => ({
    regionKey: parseInt(rKey), country: Store.regions[rKey] ? Store.regions[rKey].Country : '',
    revenue: Math.round(dailyRevenue[rKey] || 0), target,
    pct: parseFloat(Math.min(((dailyRevenue[rKey] || 0) / target) * 100, 100).toFixed(1))
  }));
  ws.send(JSON.stringify({ type: 'TARGET_UPDATE', data: progress }));
  ws.on('close', () => console.log('🔌 Client disconnected'));
});

// ─────────────────────────────────────────────
// START SERVER
// ─────────────────────────────────────────────
loadData();
const os = require('os');
const getLocalIP = () => {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address;
    }
  }
  return 'localhost';
};

server.listen(3000, '0.0.0.0', () => {
  const localIP = getLocalIP();
  console.log('\n🚀 Retail Analytics Platform is LIVE!');
  console.log('─────────────────────────────────────────');
  console.log(`💻 Local (this PC):  http://localhost:3000`);
  console.log(`📱 Phone / Tablet:   http://${localIP}:3000`);
  console.log('─────────────────────────────────────────');
  console.log('📋 Demo accounts:');
  console.log('   admin        / admin123  → Full Access (CEO)');
  console.log('   manager_us   / pass123   → USA + Canada');
  console.log('   manager_emea / pass123   → UK + Germany');
  console.log('   manager_apac / pass123   → Australia\n');
  console.log('⚠️  Phone & PC must be on the SAME WiFi network!\n');
});
