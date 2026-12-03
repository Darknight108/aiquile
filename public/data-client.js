'use strict';

(function () {
  const STORAGE_KEY = 'aiquile_portal_data_v2';
  const SESSION_KEY = 'aiquile_local_admin';

  let detectedMode = null;

  function resolveAsset(url) {
    const raw = String(url || '').trim();
    if (!raw) return 'img/aiquile-monumento.jpg';
    if (raw.startsWith('/img/')) return raw.slice(1);
    return raw;
  }

  function cloneSeed() {
    const seed = window.AIQUILE_SEED || { places: [], routes: [], festivities: [], stories: [] };
    return JSON.parse(JSON.stringify(seed));
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.places)) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    const fresh = cloneSeed();
    saveStore(fresh);
    return fresh;
  }

  function saveStore(store) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // ignore storage errors
    }
  }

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

  async function detectMode() {
    if (detectedMode) return detectedMode;
    try {
      const resp = await fetch('api/bootstrap', { cache: 'no-store' });
      if (resp.ok) {
        const ct = resp.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = await resp.json();
          if (data && Array.isArray(data.places)) {
            detectedMode = 'server';
            return detectedMode;
          }
        }
      }
    } catch {
      // Static hosting (GitHub Pages) or file://
    }
    detectedMode = 'local';
    return detectedMode;
  }

  async function apiJson(url, options = {}) {
    const resp = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || `Error HTTP ${resp.status}`);
    }
    return data;
  }

  async function bootstrap() {
    const mode = await detectMode();
    if (mode === 'server') {
      return apiJson('api/bootstrap');
    }
    const store = loadStore();
    return {
      places: store.places,
      routes: store.routes,
      festivities: store.festivities,
      stories: store.stories,
      summary: {
        totalPlaces: store.places.length,
        totalRoutes: store.routes.length,
        totalFestivities: store.festivities.length,
        totalStories: store.stories.length,
        center: store.center || { lat: -18.2030, lng: -65.1795 },
        cochabambaStop: store.cochabambaStop || {
          name: 'Parada Cono Sur — Av. República y calle Mairana',
          address: 'Av. República y calle Mairana, Cochabamba',
          lat: -17.4066,
          lng: -66.1538
        }
      }
    };
  }

  async function routeHelper(lat, lng) {
    const mode = await detectMode();
    if (mode === 'server') {
      return apiJson('api/route-helper', {
        method: 'POST',
        body: JSON.stringify({ lat, lng })
      });
    }

    const store = loadStore();
    const center = store.center || { lat: -18.2030, lng: -65.1795 };
    const stop = store.cochabambaStop || {
      name: 'Parada Cono Sur — Av. República y calle Mairana',
      address: 'Av. República y calle Mairana, Cochabamba',
      lat: -17.4066,
      lng: -66.1538
    };

    const distToAiquileKm = haversineKm(lat, lng, center.lat, center.lng);
    const distToStopKm = haversineKm(lat, lng, stop.lat, stop.lng);

    if (distToAiquileKm <= 15) {
      const nearest = store.places
        .map((p) => {
          const dKm = haversineKm(lat, lng, Number(p.lat), Number(p.lng));
          return {
            ...p,
            distanceKm: Number(dKm.toFixed(2)),
            distanceMeters: Math.round(dKm * 1000)
          };
        })
        .sort((a, b) => a.distanceMeters - b.distanceMeters)
        .slice(0, 6);

      const ret = store.routes.filter((r) => r.origin_city.toLowerCase().includes('aiquile'));
      return {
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
        nearestPlaces: nearest,
        routes: ret.length ? ret : store.routes,
        stop,
        destination: center
      };
    }

    const outbound = store.routes.filter((r) => !r.origin_city.toLowerCase().includes('retorno'));
    const estMinutesToStop = Math.max(5, Math.round((distToStopKm / 22) * 60));

    return {
      inAiquile: false,
      userLocation: { lat, lng },
      distanceToAiquileKm: Number(distToAiquileKm.toFixed(1)),
      distanceToStopKm: Number(distToStopKm.toFixed(2)),
      estimatedMinutesToStop: estMinutesToStop,
      headline: '¿No sabes cómo llegar a Aiquile? Ruta recomendada desde tu ubicación',
      summary: `Tu punto marcado está a ${distToStopKm.toFixed(1)} km de la parada interprovincial de salida hacia el Cono Sur (aprox. ${estMinutesToStop} min en movilidad urbana). El tramo carretero Cochabamba–Aiquile recorre alrededor de 195 a 218 km (3 h 30 min a 4 h).`,
      steps: [
        `1. Dirígete desde tu ubicación actual hasta la ${stop.name} (${stop.address}), situada a ${distToStopKm.toFixed(1)} km de distancia.`,
        '2. Aborda un minibús, trufi o flota de los sindicatos que cubren el corredor Cono Sur – Aiquile (tarifas referenciales desde Bs 30 a Bs 45 según modalidad).',
        '3. Al llegar al centro urbano de Aiquile, utiliza el mapa interactivo de abajo para ubicar el Museo del Charango, Iglesia de San Pedro, alojamientos, restaurantes y horarios.'
      ],
      routes: outbound.length ? outbound : store.routes,
      stop,
      destination: center
    };
  }

  async function getMe() {
    const mode = await detectMode();
    if (mode === 'server') {
      return apiJson('api/auth/me');
    }
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) throw new Error('No autenticado');
    return { user: JSON.parse(raw) };
  }

  async function login(username, password) {
    const mode = await detectMode();
    if (mode === 'server') {
      return apiJson('api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password })
      });
    }
    if (username === 'admin' && password === 'aiquile2026') {
      const user = {
        id: 1,
        username: 'admin',
        role: 'admin',
        display_name: 'Unidad de Comunicación y Turismo — Aiquile (Modo Navegador)'
      };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
      return { user };
    }
    throw new Error('Credenciales incorrectas.');
  }

  async function logout() {
    const mode = await detectMode();
    if (mode === 'server') {
      return apiJson('api/auth/logout', { method: 'POST' });
    }
    sessionStorage.removeItem(SESSION_KEY);
    return { ok: true };
  }

  function nextId(arr) {
    return arr.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;
  }

  function sanitizeItem(type, payload, existing = null) {
    const base = existing ? { ...existing } : {};
    if (type === 'places') {
      const lat = Number(payload.lat);
      const lng = Number(payload.lng);
      if (!payload.name || !payload.category || !payload.address || !payload.schedule || !payload.description || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        throw new Error('Completa nombre, categoría, dirección, horario, descripción y coordenadas.');
      }
      return {
        ...base,
        name: String(payload.name).trim(),
        category: String(payload.category).trim().toLowerCase(),
        description: String(payload.description).trim(),
        address: String(payload.address).trim(),
        schedule: String(payload.schedule).trim(),
        price_info: String(payload.price_info || 'Consultar en sitio').trim(),
        contact: String(payload.contact || '').trim(),
        phone: String(payload.phone || '').trim(),
        whatsapp: String(payload.whatsapp || '').replace(/[^\d]/g, ''),
        image_url: resolveAsset(payload.image_url),
        lat,
        lng
      };
    }
    if (type === 'routes') {
      const stop_lat = Number(payload.stop_lat);
      const stop_lng = Number(payload.stop_lng);
      if (!payload.origin_city || !payload.stop_name || !payload.stop_address || !payload.vehicle_type || !payload.fare_bob || !payload.duration || !Number.isFinite(stop_lat) || !Number.isFinite(stop_lng)) {
        throw new Error('Completa origen, parada, coordenadas, vehículo, tarifa y duración.');
      }
      return {
        ...base,
        origin_city: String(payload.origin_city).trim(),
        stop_name: String(payload.stop_name).trim(),
        stop_address: String(payload.stop_address).trim(),
        stop_lat,
        stop_lng,
        vehicle_type: String(payload.vehicle_type).trim(),
        syndicate_name: String(payload.syndicate_name || 'Sindicato local').trim(),
        fare_bob: String(payload.fare_bob).trim(),
        duration: String(payload.duration).trim(),
        frequency: String(payload.frequency || 'Salidas regulares').trim(),
        schedule: String(payload.schedule || 'Consultar en parada').trim(),
        notes: String(payload.notes || '').trim()
      };
    }
    if (type === 'festivities') {
      if (!payload.title || !payload.date_label || !payload.category || !payload.location || !payload.description) {
        throw new Error('Completa título, fecha, categoría, lugar y descripción.');
      }
      return {
        ...base,
        title: String(payload.title).trim(),
        month_num: Number(payload.month_num) || 0,
        date_label: String(payload.date_label).trim(),
        category: String(payload.category).trim().toLowerCase(),
        location: String(payload.location).trim(),
        description: String(payload.description).trim(),
        highlights: String(payload.highlights || '').trim(),
        image_url: resolveAsset(payload.image_url || 'img/inauguracion-festival.jpg')
      };
    }
    if (!payload.title || !payload.subtitle || !payload.tag || !payload.author_or_source || !payload.summary || !payload.content) {
      throw new Error('Completa título, subtítulo, etiqueta, autor, resumen y texto.');
    }
    return {
      ...base,
      title: String(payload.title).trim(),
      subtitle: String(payload.subtitle).trim(),
      tag: String(payload.tag).trim().toLowerCase(),
      author_or_source: String(payload.author_or_source).trim(),
      read_time: String(payload.read_time || '3 min de lectura').trim(),
      summary: String(payload.summary).trim(),
      content: String(payload.content).trim(),
      quote: String(payload.quote || '').trim(),
      image_url: resolveAsset(payload.image_url || 'img/orquesta-charangos.jpg')
    };
  }

  async function createItem(type, payload) {
    const mode = await detectMode();
    if (mode === 'server') {
      return apiJson(`api/${type}`, { method: 'POST', body: JSON.stringify(payload) });
    }
    const store = loadStore();
    const item = sanitizeItem(type, payload);
    item.id = nextId(store[type]);
    store[type].push(item);
    saveStore(store);
    return item;
  }

  async function updateItem(type, id, payload) {
    const mode = await detectMode();
    if (mode === 'server') {
      return apiJson(`api/${type}/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
    }
    const store = loadStore();
    const idx = store[type].findIndex((x) => Number(x.id) === Number(id));
    if (idx === -1) throw new Error('Registro no encontrado.');
    const updated = sanitizeItem(type, payload, store[type][idx]);
    updated.id = Number(id);
    store[type][idx] = updated;
    saveStore(store);
    return updated;
  }

  async function deleteItem(type, id) {
    const mode = await detectMode();
    if (mode === 'server') {
      return apiJson(`api/${type}/${id}`, { method: 'DELETE' });
    }
    const store = loadStore();
    store[type] = store[type].filter((x) => Number(x.id) !== Number(id));
    saveStore(store);
    return { deleted: true, id };
  }

  function resetLocalData() {
    const fresh = cloneSeed();
    saveStore(fresh);
    return fresh;
  }

  window.AiquileClient = {
    detectMode,
    getMode: () => detectedMode || 'local',
    resolveAsset,
    bootstrap,
    routeHelper,
    getMe,
    login,
    logout,
    createItem,
    updateItem,
    deleteItem,
    resetLocalData
  };
})();
