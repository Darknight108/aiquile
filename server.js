'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { URL } = require('node:url');
const { db, verifyPassword } = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.resolve(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

const AIQUILE_CENTER = { lat: -18.2030, lng: -65.1795 };
const CBBA_STOP = {
  name: 'Parada Cono Sur — Av. República y calle Mairana',
  address: 'Av. República y calle Mairana, Cochabamba',
  lat: -17.4066,
  lng: -66.1538
};

const VALID_PLACE_CATEGORIES = new Set([
  'museo',
  'plaza',
  'iglesia',
  'restaurante',
  'alojamiento',
  'artesano',
  'naturaleza',
  'transporte'
]);

const VALID_FESTIVITY_CATEGORIES = new Set([
  'cultural',
  'religiosa',
  'feria',
  'comunitaria'
]);

const VALID_STORY_TAGS = new Set([
  'historia',
  'testimonio',
  'gastronomia',
  'patrimonio'
]);

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 1024 * 1024) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const result = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

function getAuthenticatedUser(req) {
  const cookies = parseCookies(req);
  const token = cookies.aiquile_session;
  if (!token) return null;

  db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
  const row = db.prepare(`
    SELECT u.id, u.username, u.role, u.display_name
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > datetime('now')
  `).get(token);

  return row || null;
}

function requireAuth(req, res) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    sendJson(res, 401, { error: 'Sesión no iniciada o expirada.' });
    return null;
  }
  return user;
}

function strVal(v) {
  return typeof v === 'string' ? v.trim() : '';
}

function numVal(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function serveStatic(reqPath, res) {
  let cleanPath = reqPath === '/' ? '/index.html' : reqPath;
  try {
    cleanPath = decodeURIComponent(cleanPath);
  } catch {
    res.writeHead(400);
    res.end('Ruta inválida');
    return;
  }
  const rel = cleanPath.replace(/^\/+/, '');
  const fullPath = path.resolve(PUBLIC_DIR, rel);

  if (fullPath !== PUBLIC_DIR && !fullPath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end('Acceso denegado');
    return;
  }

  fs.stat(fullPath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Archivo no encontrado');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime });
    fs.createReadStream(fullPath).pipe(res);
  });
}

function handleBootstrap(res) {
  const places = db.prepare('SELECT * FROM places ORDER BY featured DESC, id ASC').all();
  const routes = db.prepare('SELECT * FROM transport_routes ORDER BY id ASC').all();
  const festivities = db.prepare('SELECT * FROM festivities ORDER BY CASE WHEN month_num = 0 THEN 13 ELSE month_num END ASC, id ASC').all();
  const stories = db.prepare('SELECT * FROM stories ORDER BY id ASC').all();

  sendJson(res, 200, {
    places,
    routes,
    festivities,
    stories,
    summary: {
      totalPlaces: places.length,
      totalRoutes: routes.length,
      totalFestivities: festivities.length,
      totalStories: stories.length,
      center: AIQUILE_CENTER,
      cochabambaStop: CBBA_STOP
    }
  });
}

async function handleRouteHelper(req, res) {
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, 400, { error: err.message === 'INVALID_JSON' ? 'JSON inválido' : 'Solicitud demasiado grande' });
    return;
  }

  const lat = numVal(body.lat);
  const lng = numVal(body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    sendJson(res, 400, { error: 'Coordenadas inválidas. Marca un punto en el mapa o usa el GPS.' });
    return;
  }

  const distToAiquileKm = haversineKm(lat, lng, AIQUILE_CENTER.lat, AIQUILE_CENTER.lng);
  const distToStopKm = haversineKm(lat, lng, CBBA_STOP.lat, CBBA_STOP.lng);
  const allRoutes = db.prepare('SELECT * FROM transport_routes ORDER BY id ASC').all();

  if (distToAiquileKm <= 15) {
    const places = db.prepare('SELECT * FROM places ORDER BY featured DESC, id ASC').all()
      .map((p) => {
        const dKm = haversineKm(lat, lng, p.lat, p.lng);
        return {
          ...p,
          distanceKm: Number(dKm.toFixed(2)),
          distanceMeters: Math.round(dKm * 1000)
        };
      })
      .sort((a, b) => a.distanceMeters - b.distanceMeters);

    const returnRoutes = allRoutes.filter((r) => r.origin_city.toLowerCase().includes('aiquile'));

    sendJson(res, 200, {
      inAiquile: true,
      userLocation: { lat, lng },
      distanceToAiquileKm: Number(distToAiquileKm.toFixed(2)),
      headline: 'Ya te encuentras en Aiquile',
      summary: `Estás a ${distToAiquileKm.toFixed(1)} km del centro urbano. Te mostramos los puntos turísticos, alojamientos, restaurantes y paradas más cercanos a tu ubicación actual.`,
      steps: [
        'Camina o solicita traslado local hacia la Plaza Principal Zenón Delgadillo como punto de referencia central.',
        'Consulta abajo los lugares ordenados por cercanía y revisa sus horarios de atención.',
        'Si planificas tu retorno a Cochabamba, la parada interprovincial opera en Av. Bolívar y calle Terán.'
      ],
      nearestPlaces: places.slice(0, 6),
      routes: returnRoutes.length ? returnRoutes : allRoutes,
      stop: CBBA_STOP,
      destination: AIQUILE_CENTER
    });
    return;
  }

  const outboundRoutes = allRoutes.filter((r) => !r.origin_city.toLowerCase().includes('retorno'));
  const estMinutesToStop = Math.max(5, Math.round((distToStopKm / 22) * 60));
  const roadEstimateKm = Math.round(Math.max(195, distToAiquileKm * 1.38));

  sendJson(res, 200, {
    inAiquile: false,
    userLocation: { lat, lng },
    distanceToAiquileKm: Number(distToAiquileKm.toFixed(1)),
    distanceToStopKm: Number(distToStopKm.toFixed(2)),
    estimatedMinutesToStop: estMinutesToStop,
    roadEstimateKm,
    headline: '¿No sabes cómo llegar a Aiquile? Ruta recomendada desde tu ubicación',
    summary: `Tu punto marcado está a ${distToStopKm.toFixed(1)} km de la parada interprovincial de salida hacia el Cono Sur (aprox. ${estMinutesToStop} min en movilidad urbana). El tramo carretero Cochabamba–Aiquile recorre alrededor de 195 a 218 km (3 h 30 min a 4 h).`,
    steps: [
      `1. Dirígete desde tu ubicación actual hasta la ${CBBA_STOP.name} (${CBBA_STOP.address}), situada a ${distToStopKm.toFixed(1)} km de distancia.`,
      '2. Aborda un minibús, trufi o flota de los sindicatos que cubren el corredor Cono Sur – Aiquile (tarifas referenciales desde Bs 30 a Bs 45 según modalidad).',
      '3. Al llegar al centro urbano de Aiquile, utiliza el mapa interactivo de abajo para ubicar el Museo del Charango, Iglesia de San Pedro, alojamientos, restaurantes y horarios.'
    ],
    routes: outboundRoutes.length ? outboundRoutes : allRoutes,
    stop: CBBA_STOP,
    destination: AIQUILE_CENTER
  });
}

async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const method = req.method.toUpperCase();

  if (!pathname.startsWith('/api/')) {
    if (method !== 'GET' && method !== 'HEAD') {
      sendJson(res, 405, { error: 'Método no permitido' });
      return;
    }
    serveStatic(pathname, res);
    return;
  }

  // Public GET endpoints
  if (method === 'GET' && pathname === '/api/bootstrap') {
    handleBootstrap(res);
    return;
  }

  if (method === 'GET' && pathname === '/api/places') {
    const rows = db.prepare('SELECT * FROM places ORDER BY featured DESC, id ASC').all();
    sendJson(res, 200, rows);
    return;
  }

  if (method === 'GET' && pathname === '/api/routes') {
    const rows = db.prepare('SELECT * FROM transport_routes ORDER BY id ASC').all();
    sendJson(res, 200, rows);
    return;
  }

  if (method === 'GET' && pathname === '/api/festivities') {
    const rows = db.prepare('SELECT * FROM festivities ORDER BY CASE WHEN month_num = 0 THEN 13 ELSE month_num END ASC, id ASC').all();
    sendJson(res, 200, rows);
    return;
  }

  if (method === 'GET' && pathname === '/api/stories') {
    const rows = db.prepare('SELECT * FROM stories ORDER BY id ASC').all();
    sendJson(res, 200, rows);
    return;
  }

  if (method === 'POST' && pathname === '/api/route-helper') {
    await handleRouteHelper(req, res);
    return;
  }

  // Auth endpoints
  if (method === 'GET' && pathname === '/api/auth/me') {
    const user = getAuthenticatedUser(req);
    if (!user) {
      sendJson(res, 401, { error: 'No autenticado' });
      return;
    }
    sendJson(res, 200, { user });
    return;
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { error: 'JSON inválido' });
      return;
    }
    const username = strVal(body.username);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password) {
      sendJson(res, 400, { error: 'Ingresa usuario y contraseña.' });
      return;
    }
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user || !verifyPassword(password, user.password_hash)) {
      sendJson(res, 401, { error: 'Credenciales incorrectas.' });
      return;
    }

    const token = crypto.randomBytes(32).toString('hex');
    db.prepare(`
      INSERT INTO sessions (token, user_id, expires_at)
      VALUES (?, ?, datetime('now', '+24 hours'))
    `).run(token, user.id);

    sendJson(
      res,
      200,
      {
        user: {
          id: user.id,
          username: user.username,
          role: user.role,
          display_name: user.display_name
        }
      },
      {
        'Set-Cookie': `aiquile_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400`
      }
    );
    return;
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    const cookies = parseCookies(req);
    if (cookies.aiquile_session) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(cookies.aiquile_session);
    }
    sendJson(
      res,
      200,
      { ok: true },
      {
        'Set-Cookie': 'aiquile_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'
      }
    );
    return;
  }

  // Protected CRUD endpoints
  const authUser = requireAuth(req, res);
  if (!authUser) return;

  let body = {};
  if (method === 'POST' || method === 'PUT') {
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { error: 'Cuerpo JSON inválido' });
      return;
    }
  }

  // Places CRUD
  const placeMatch = pathname.match(/^\/api\/places(?:\/(\d+))?$/);
  if (placeMatch) {
    const id = placeMatch[1] ? Number(placeMatch[1]) : null;
    if (method === 'POST' && !id) {
      const name = strVal(body.name);
      const category = strVal(body.category).toLowerCase();
      const description = strVal(body.description);
      const address = strVal(body.address);
      const schedule = strVal(body.schedule);
      const price_info = strVal(body.price_info) || 'Consultar en sitio';
      const contact = strVal(body.contact);
      const phone = strVal(body.phone);
      const whatsapp = strVal(body.whatsapp).replace(/[^\d]/g, '');
      const image_url = strVal(body.image_url);
      const lat = numVal(body.lat);
      const lng = numVal(body.lng);
      const featured = body.featured ? 1 : 0;
      const verified = body.verified === false || body.verified === 0 ? 0 : 1;

      if (!name || !VALID_PLACE_CATEGORIES.has(category) || !description || !address || !schedule || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        sendJson(res, 400, { error: 'Completa nombre, categoría válida, descripción, dirección, horario y coordenadas.' });
        return;
      }

      const info = db.prepare(`
        INSERT INTO places (name, category, description, address, schedule, price_info, contact, phone, whatsapp, image_url, lat, lng, featured, verified, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).run(name, category, description, address, schedule, price_info, contact, phone, whatsapp, image_url, lat, lng, featured, verified);

      const created = db.prepare('SELECT * FROM places WHERE id = ?').get(info.lastInsertRowid);
      sendJson(res, 201, created);
      return;
    }
    if (method === 'PUT' && id) {
      const existing = db.prepare('SELECT * FROM places WHERE id = ?').get(id);
      if (!existing) {
        sendJson(res, 404, { error: 'Lugar no encontrado.' });
        return;
      }
      const name = strVal(body.name);
      const category = strVal(body.category).toLowerCase();
      const description = strVal(body.description);
      const address = strVal(body.address);
      const schedule = strVal(body.schedule);
      const price_info = strVal(body.price_info) || 'Consultar en sitio';
      const contact = strVal(body.contact);
      const phone = strVal(body.phone);
      const whatsapp = strVal(body.whatsapp).replace(/[^\d]/g, '');
      const image_url = strVal(body.image_url);
      const lat = numVal(body.lat);
      const lng = numVal(body.lng);
      const featured = body.featured ? 1 : 0;
      const verified = body.verified === false || body.verified === 0 ? 0 : 1;

      if (!name || !VALID_PLACE_CATEGORIES.has(category) || !description || !address || !schedule || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        sendJson(res, 400, { error: 'Campos inválidos para actualizar el lugar.' });
        return;
      }

      db.prepare(`
        UPDATE places
        SET name = ?, category = ?, description = ?, address = ?, schedule = ?, price_info = ?, contact = ?, phone = ?, whatsapp = ?, image_url = ?, lat = ?, lng = ?, featured = ?, verified = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(name, category, description, address, schedule, price_info, contact, phone, whatsapp, image_url, lat, lng, featured, verified, id);

      const updated = db.prepare('SELECT * FROM places WHERE id = ?').get(id);
      sendJson(res, 200, updated);
      return;
    }
    if (method === 'DELETE' && id) {
      const info = db.prepare('DELETE FROM places WHERE id = ?').run(id);
      if (info.changes === 0) {
        sendJson(res, 404, { error: 'Lugar no encontrado.' });
        return;
      }
      sendJson(res, 200, { deleted: true, id });
      return;
    }
  }

  // Transport routes CRUD
  const routeMatch = pathname.match(/^\/api\/routes(?:\/(\d+))?$/);
  if (routeMatch) {
    const id = routeMatch[1] ? Number(routeMatch[1]) : null;
    if (method === 'POST' && !id) {
      const origin_city = strVal(body.origin_city);
      const stop_name = strVal(body.stop_name);
      const stop_address = strVal(body.stop_address);
      const stop_lat = numVal(body.stop_lat);
      const stop_lng = numVal(body.stop_lng);
      const vehicle_type = strVal(body.vehicle_type);
      const syndicate_name = strVal(body.syndicate_name);
      const fare_bob = strVal(body.fare_bob);
      const duration = strVal(body.duration);
      const frequency = strVal(body.frequency);
      const schedule = strVal(body.schedule);
      const notes = strVal(body.notes);

      if (!origin_city || !stop_name || !stop_address || !Number.isFinite(stop_lat) || !Number.isFinite(stop_lng) || !vehicle_type || !fare_bob || !duration) {
        sendJson(res, 400, { error: 'Completa origen, parada, coordenadas, tipo de vehículo, tarifa y duración.' });
        return;
      }

      const info = db.prepare(`
        INSERT INTO transport_routes (origin_city, stop_name, stop_address, stop_lat, stop_lng, vehicle_type, syndicate_name, fare_bob, duration, frequency, schedule, notes, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).run(origin_city, stop_name, stop_address, stop_lat, stop_lng, vehicle_type, syndicate_name || 'Sindicato local', fare_bob, duration, frequency || 'Salidas regulares', schedule || 'Consultar en parada', notes);

      sendJson(res, 201, db.prepare('SELECT * FROM transport_routes WHERE id = ?').get(info.lastInsertRowid));
      return;
    }
    if (method === 'PUT' && id) {
      const existing = db.prepare('SELECT * FROM transport_routes WHERE id = ?').get(id);
      if (!existing) {
        sendJson(res, 404, { error: 'Ruta no encontrada.' });
        return;
      }
      const origin_city = strVal(body.origin_city);
      const stop_name = strVal(body.stop_name);
      const stop_address = strVal(body.stop_address);
      const stop_lat = numVal(body.stop_lat);
      const stop_lng = numVal(body.stop_lng);
      const vehicle_type = strVal(body.vehicle_type);
      const syndicate_name = strVal(body.syndicate_name);
      const fare_bob = strVal(body.fare_bob);
      const duration = strVal(body.duration);
      const frequency = strVal(body.frequency);
      const schedule = strVal(body.schedule);
      const notes = strVal(body.notes);

      if (!origin_city || !stop_name || !stop_address || !Number.isFinite(stop_lat) || !Number.isFinite(stop_lng) || !vehicle_type || !fare_bob || !duration) {
        sendJson(res, 400, { error: 'Datos inválidos para actualizar la ruta.' });
        return;
      }

      db.prepare(`
        UPDATE transport_routes
        SET origin_city = ?, stop_name = ?, stop_address = ?, stop_lat = ?, stop_lng = ?, vehicle_type = ?, syndicate_name = ?, fare_bob = ?, duration = ?, frequency = ?, schedule = ?, notes = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(origin_city, stop_name, stop_address, stop_lat, stop_lng, vehicle_type, syndicate_name || 'Sindicato local', fare_bob, duration, frequency || 'Salidas regulares', schedule || 'Consultar en parada', notes, id);

      sendJson(res, 200, db.prepare('SELECT * FROM transport_routes WHERE id = ?').get(id));
      return;
    }
    if (method === 'DELETE' && id) {
      const info = db.prepare('DELETE FROM transport_routes WHERE id = ?').run(id);
      if (info.changes === 0) {
        sendJson(res, 404, { error: 'Ruta no encontrada.' });
        return;
      }
      sendJson(res, 200, { deleted: true, id });
      return;
    }
  }

  // Festivities CRUD
  const festMatch = pathname.match(/^\/api\/festivities(?:\/(\d+))?$/);
  if (festMatch) {
    const id = festMatch[1] ? Number(festMatch[1]) : null;
    if (method === 'POST' && !id) {
      const title = strVal(body.title);
      const month_num = Number.isInteger(Number(body.month_num)) ? Number(body.month_num) : 0;
      const date_label = strVal(body.date_label);
      const category = strVal(body.category).toLowerCase();
      const location = strVal(body.location);
      const description = strVal(body.description);
      const highlights = strVal(body.highlights);
      const image_url = strVal(body.image_url);

      if (!title || !date_label || !VALID_FESTIVITY_CATEGORIES.has(category) || !location || !description || month_num < 0 || month_num > 12) {
        sendJson(res, 400, { error: 'Completa título, mes (0–12), fecha, categoría válida, lugar y descripción.' });
        return;
      }

      const info = db.prepare(`
        INSERT INTO festivities (title, month_num, date_label, category, location, description, highlights, image_url, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).run(title, month_num, date_label, category, location, description, highlights, image_url);

      sendJson(res, 201, db.prepare('SELECT * FROM festivities WHERE id = ?').get(info.lastInsertRowid));
      return;
    }
    if (method === 'PUT' && id) {
      const existing = db.prepare('SELECT * FROM festivities WHERE id = ?').get(id);
      if (!existing) {
        sendJson(res, 404, { error: 'Festividad no encontrada.' });
        return;
      }
      const title = strVal(body.title);
      const month_num = Number.isInteger(Number(body.month_num)) ? Number(body.month_num) : 0;
      const date_label = strVal(body.date_label);
      const category = strVal(body.category).toLowerCase();
      const location = strVal(body.location);
      const description = strVal(body.description);
      const highlights = strVal(body.highlights);
      const image_url = strVal(body.image_url);

      if (!title || !date_label || !VALID_FESTIVITY_CATEGORIES.has(category) || !location || !description || month_num < 0 || month_num > 12) {
        sendJson(res, 400, { error: 'Datos inválidos para actualizar la festividad.' });
        return;
      }

      db.prepare(`
        UPDATE festivities
        SET title = ?, month_num = ?, date_label = ?, category = ?, location = ?, description = ?, highlights = ?, image_url = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(title, month_num, date_label, category, location, description, highlights, image_url, id);

      sendJson(res, 200, db.prepare('SELECT * FROM festivities WHERE id = ?').get(id));
      return;
    }
    if (method === 'DELETE' && id) {
      const info = db.prepare('DELETE FROM festivities WHERE id = ?').run(id);
      if (info.changes === 0) {
        sendJson(res, 404, { error: 'Festividad no encontrada.' });
        return;
      }
      sendJson(res, 200, { deleted: true, id });
      return;
    }
  }

  // Stories CRUD
  const storyMatch = pathname.match(/^\/api\/stories(?:\/(\d+))?$/);
  if (storyMatch) {
    const id = storyMatch[1] ? Number(storyMatch[1]) : null;
    if (method === 'POST' && !id) {
      const title = strVal(body.title);
      const subtitle = strVal(body.subtitle);
      const tag = strVal(body.tag).toLowerCase();
      const author_or_source = strVal(body.author_or_source);
      const read_time = strVal(body.read_time) || '3 min de lectura';
      const summary = strVal(body.summary);
      const content = strVal(body.content);
      const quote = strVal(body.quote);
      const image_url = strVal(body.image_url);

      if (!title || !subtitle || !VALID_STORY_TAGS.has(tag) || !author_or_source || !summary || !content) {
        sendJson(res, 400, { error: 'Completa título, subtítulo, etiqueta válida, autor/fuente, resumen y contenido.' });
        return;
      }

      const info = db.prepare(`
        INSERT INTO stories (title, subtitle, tag, author_or_source, read_time, summary, content, quote, image_url, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).run(title, subtitle, tag, author_or_source, read_time, summary, content, quote, image_url);

      sendJson(res, 201, db.prepare('SELECT * FROM stories WHERE id = ?').get(info.lastInsertRowid));
      return;
    }
    if (method === 'PUT' && id) {
      const existing = db.prepare('SELECT * FROM stories WHERE id = ?').get(id);
      if (!existing) {
        sendJson(res, 404, { error: 'Relato no encontrado.' });
        return;
      }
      const title = strVal(body.title);
      const subtitle = strVal(body.subtitle);
      const tag = strVal(body.tag).toLowerCase();
      const author_or_source = strVal(body.author_or_source);
      const read_time = strVal(body.read_time) || '3 min de lectura';
      const summary = strVal(body.summary);
      const content = strVal(body.content);
      const quote = strVal(body.quote);
      const image_url = strVal(body.image_url);

      if (!title || !subtitle || !VALID_STORY_TAGS.has(tag) || !author_or_source || !summary || !content) {
        sendJson(res, 400, { error: 'Datos inválidos para actualizar el relato.' });
        return;
      }

      db.prepare(`
        UPDATE stories
        SET title = ?, subtitle = ?, tag = ?, author_or_source = ?, read_time = ?, summary = ?, content = ?, quote = ?, image_url = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(title, subtitle, tag, author_or_source, read_time, summary, content, quote, image_url, id);

      sendJson(res, 200, db.prepare('SELECT * FROM stories WHERE id = ?').get(id));
      return;
    }
    if (method === 'DELETE' && id) {
      const info = db.prepare('DELETE FROM stories WHERE id = ?').run(id);
      if (info.changes === 0) {
        sendJson(res, 404, { error: 'Relato no encontrado.' });
        return;
      }
      sendJson(res, 200, { deleted: true, id });
      return;
    }
  }

  sendJson(res, 404, { error: 'Endpoint no encontrado' });
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error('Error en solicitud:', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Error interno del servidor' });
    }
  });
});

server.listen(PORT, () => {
  console.log(`Portal Turístico y Cultural de Aiquile activo en http://localhost:${PORT}`);
});
