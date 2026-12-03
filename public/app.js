'use strict';

(function () {
  const CATEGORY_META = {
    museo: { label: 'Museo', color: '#16161a', short: 'M' },
    plaza: { label: 'Plaza', color: '#1f6e58', short: 'P' },
    iglesia: { label: 'Iglesia', color: '#5b3872', short: 'I' },
    restaurante: { label: 'Restaurante', color: '#b5531e', short: 'R' },
    alojamiento: { label: 'Alojamiento', color: '#d9822b', short: 'A' },
    artesano: { label: 'Artesano', color: '#a81c4c', short: 'L' },
    naturaleza: { label: 'Naturaleza', color: '#1d633b', short: 'N' },
    transporte: { label: 'Parada', color: '#0e7490', short: 'T' }
  };

  const state = {
    places: [],
    routes: [],
    festivities: [],
    stories: [],
    center: { lat: -18.2030, lng: -65.1795 },
    cochabambaStop: { lat: -17.4066, lng: -66.1538, name: 'Parada Cono Sur — Av. República y calle Mairana' },
    selectedCategory: 'all',
    searchQuery: '',
    selectedPlaceId: null,
    selectedFestCat: 'all',
    routeMap: null,
    routeLayerGroup: null,
    localMap: null,
    localMarkersById: new Map()
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function hasLeaflet() {
    return typeof window.L !== 'undefined';
  }

  function makePinIcon(color, letter) {
    return window.L.divIcon({
      className: '',
      html: `<div class="custom-pin" style="background:${color};"><span>${esc(letter)}</span></div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 30],
      popupAnchor: [0, -28]
    });
  }

  function buildContactButtons(place, compact = false) {
    const btns = [];
    const cleanWa = String(place.whatsapp || '').replace(/[^\d]/g, '');
    const cleanPhone = String(place.phone || '').trim();
    const isCommercial = ['alojamiento', 'restaurante', 'artesano', 'museo'].includes(place.category);

    if (cleanWa) {
      const msg = encodeURIComponent(`Hola, vi la información de "${place.name}" en el portal Visita Aiquile y quisiera consultar sobre horarios o reservas.`);
      btns.push(
        `<a class="btn btn-whatsapp btn-sm" href="https://wa.me/${esc(cleanWa)}?text=${msg}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation();">WhatsApp</a>`
      );
    }

    if (cleanPhone) {
      btns.push(
        `<a class="btn btn-outline btn-sm" href="tel:${esc(cleanPhone)}" onclick="event.stopPropagation();">Llamar</a>`
      );
    } else if (isCommercial && !cleanWa) {
      btns.push(
        `<a class="btn btn-soft btn-sm" href="tel:+59144343537" onclick="event.stopPropagation();" title="Contacto referencial de información turística GAM Aiquile">Info turística GAM</a>`
      );
    }

    if (!compact) {
      const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.lat},${place.lng}`)}`;
      btns.push(
        `<a class="btn btn-soft btn-sm" href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation();">Google Maps</a>`
      );
    }

    return btns.join('');
  }

  function initMaps() {
    if (!hasLeaflet()) {
      document.getElementById('routeMap').innerHTML = `
        <div class="map-fallback">
          <strong>Mapa interactivo sin conexión externa</strong>
          <p>Puedes seguir usando los botones de ubicación, paradas, precios, horarios y calendario. Coordenadas de referencia: Cochabamba (${state.cochabambaStop.lat}, ${state.cochabambaStop.lng}) → Aiquile (${state.center.lat}, ${state.center.lng}).</p>
        </div>`;
      document.getElementById('localMap').innerHTML = `
        <div class="map-fallback">
          <strong>Mapa urbano de Aiquile</strong>
          <p>Sin conexión a OpenStreetMap. Haz clic en cualquier tarjeta de la izquierda para consultar dirección, horarios, contacto y abrir en Google Maps.</p>
        </div>`;
      return;
    }

    state.routeMap = window.L.map('routeMap').setView([-17.80, -65.65], 8);
    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap'
    }).addTo(state.routeMap);
    state.routeLayerGroup = window.L.layerGroup().addTo(state.routeMap);

    state.routeMap.on('click', (e) => {
      clearPresetActive();
      queryRouteHelper(e.latlng.lat, e.latlng.lng);
    });

    state.localMap = window.L.map('localMap').setView([state.center.lat, state.center.lng], 16);
    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap'
    }).addTo(state.localMap);
  }

  function clearPresetActive() {
    document.querySelectorAll('#como-llegar .preset-row .chip').forEach((c) => c.classList.remove('active'));
  }

  async function queryRouteHelper(lat, lng) {
    try {
      const data = await window.AiquileClient.routeHelper(lat, lng);
      renderRouteResult(data);
    } catch (err) {
      document.getElementById('routeHeadline').textContent = 'No se pudo calcular la orientación';
      document.getElementById('routeSummary').textContent = err.message;
    }
  }

  function renderRouteResult(data) {
    const banner = document.getElementById('routeBanner');
    banner.classList.toggle('in-aiquile', Boolean(data.inAiquile));
    document.getElementById('routeHeadline').textContent = data.headline;
    document.getElementById('routeSummary').textContent = data.summary;

    const stepsEl = document.getElementById('routeSteps');
    stepsEl.innerHTML = (data.steps || []).map((s) => `<li>${esc(s)}</li>`).join('');

    const cardsEl = document.getElementById('routeCards');
    const titleEl = document.getElementById('routeListTitle');

    if (data.inAiquile && Array.isArray(data.nearestPlaces)) {
      titleEl.textContent = 'Lugares y servicios más cercanos a tu ubicación en Aiquile';
      cardsEl.innerHTML = data.nearestPlaces.map((p) => {
        const meta = CATEGORY_META[p.category] || { label: p.category };
        const distTxt = p.distanceMeters < 1000 ? `${p.distanceMeters} m` : `${p.distanceKm} km`;
        return `
          <div class="route-card">
            <div class="route-card-top">
              <strong>${esc(p.name)}</strong>
              <span class="fare-pill">${esc(meta.label)} · a ${esc(distTxt)}</span>
            </div>
            <div style="font-size:0.84rem; color:var(--ink-muted);">
              <div><strong>Horario:</strong> ${esc(p.schedule)}</div>
              <div><strong>Dirección:</strong> ${esc(p.address)}</div>
            </div>
            <div class="contact-actions" style="margin-top:0.55rem;">
              <button type="button" class="btn btn-primary btn-sm js-jump-place" data-id="${p.id}">Ver en mapa local</button>
              ${buildContactButtons(p, true)}
            </div>
          </div>`;
      }).join('');

      cardsEl.querySelectorAll('.js-jump-place').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pid = Number(btn.dataset.id);
          document.getElementById('mapa-servicios').scrollIntoView({ behavior: 'smooth' });
          selectPlace(pid, true);
        });
      });
    } else {
      titleEl.textContent = 'Minibuses, flotas, paradas y precios de pasajes';
      cardsEl.innerHTML = (data.routes || []).map((r) => `
        <div class="route-card">
          <div class="route-card-top">
            <strong>${esc(r.vehicle_type)}</strong>
            <span class="fare-pill">${esc(r.fare_bob)}</span>
          </div>
          <div style="font-size:0.85rem; color:var(--ink);">
            <strong>Parada:</strong> ${esc(r.stop_name)} — ${esc(r.stop_address)}
          </div>
          <div class="route-meta">
            <div><strong>Sindicato:</strong> ${esc(r.syndicate_name)}</div>
            <div><strong>Duración:</strong> ${esc(r.duration)}</div>
            <div><strong>Horarios:</strong> ${esc(r.schedule)}</div>
            <div><strong>Frecuencia:</strong> ${esc(r.frequency)}</div>
          </div>
          ${r.notes ? `<div style="font-size:0.8rem; color:var(--ink-muted); margin-top:0.45rem;">${esc(r.notes)}</div>` : ''}
        </div>
      `).join('');
    }

    if (hasLeaflet() && state.routeMap && state.routeLayerGroup) {
      state.routeLayerGroup.clearLayers();
      const userPt = [data.userLocation.lat, data.userLocation.lng];
      const userMarker = window.L.marker(userPt, {
        icon: makePinIcon('#a81c4c', 'Tú')
      }).bindPopup('<strong>Tu ubicación marcada</strong>');
      userMarker.addTo(state.routeLayerGroup);

      if (data.inAiquile) {
        const plazaPt = [data.destination.lat, data.destination.lng];
        window.L.marker(plazaPt, {
          icon: makePinIcon('#16161a', 'A')
        }).bindPopup('<strong>Plaza Principal de Aiquile</strong>').addTo(state.routeLayerGroup);
        state.routeMap.setView(userPt, 15);
      } else {
        const stopPt = [data.stop.lat, data.stop.lng];
        const destPt = [data.destination.lat, data.destination.lng];

        window.L.marker(stopPt, {
          icon: makePinIcon('#0e7490', 'P')
        }).bindPopup(`<strong>${esc(data.stop.name)}</strong><br>${esc(data.stop.address)}`).addTo(state.routeLayerGroup);

        window.L.marker(destPt, {
          icon: makePinIcon('#16161a', 'A')
        }).bindPopup('<strong>Aiquile — Capital del Charango</strong>').addTo(state.routeLayerGroup);

        window.L.polyline([userPt, stopPt], {
          color: '#a81c4c',
          weight: 3,
          dashArray: '6, 6'
        }).addTo(state.routeLayerGroup);

        window.L.polyline([stopPt, destPt], {
          color: '#0e7490',
          weight: 4
        }).addTo(state.routeLayerGroup);

        const bounds = window.L.latLngBounds([userPt, stopPt, destPt]);
        state.routeMap.fitBounds(bounds, { padding: [32, 32] });
      }
    }
  }

  function getFilteredPlaces() {
    const q = state.searchQuery.trim().toLowerCase();
    return state.places.filter((p) => {
      if (state.selectedCategory !== 'all' && p.category !== state.selectedCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = `${p.name} ${p.description} ${p.address} ${p.schedule} ${p.category}`.toLowerCase();
      return haystack.includes(q);
    });
  }

  function renderPlaces() {
    const filtered = getFilteredPlaces();
    const listEl = document.getElementById('placesList');

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="panel"><p style="margin:0; color:var(--ink-muted);">No se encontraron lugares que coincidan con tu búsqueda.</p></div>`;
    } else {
      listEl.innerHTML = filtered.map((p) => {
        const meta = CATEGORY_META[p.category] || { label: p.category, color: '#16161a', short: '•' };
        const isActive = state.selectedPlaceId === p.id;
        const imgUrl = window.AiquileClient.resolveAsset(p.image_url || 'img/aiquile-monumento.jpg');
        return `
          <article class="place-card ${isActive ? 'active' : ''}" data-place-id="${p.id}">
            <img class="place-thumb" src="${esc(imgUrl)}" alt="${esc(p.name)}" loading="lazy" />
            <div class="place-body">
              <div>
                <div class="place-card-head">
                  <h3>${esc(p.name)}</h3>
                  <span class="badge badge-${esc(p.category)}">${esc(meta.label)}</span>
                </div>
                <p class="place-desc">${esc(p.description)}</p>
              </div>
              <div class="place-details">
                <div class="place-detail-row"><strong>Horario:</strong> <span>${esc(p.schedule)}</span></div>
                <div class="place-detail-row"><strong>Dirección:</strong> <span>${esc(p.address)}</span></div>
                <div class="place-detail-row"><strong>Referencia:</strong> <span>${esc(p.price_info)}</span></div>
              </div>
              <div class="contact-actions">
                ${buildContactButtons(p, false)}
              </div>
            </div>
          </article>`;
      }).join('');

      listEl.querySelectorAll('.place-card').forEach((card) => {
        card.addEventListener('click', () => {
          selectPlace(Number(card.dataset.placeId), true);
        });
      });
    }

    if (hasLeaflet() && state.localMap) {
      for (const m of state.localMarkersById.values()) {
        state.localMap.removeLayer(m);
      }
      state.localMarkersById.clear();

      for (const p of filtered) {
        const meta = CATEGORY_META[p.category] || { label: p.category, color: '#16161a', short: '•' };
        const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.lat},${p.lng}`)}`;
        const cleanWa = String(p.whatsapp || '').replace(/[^\d]/g, '');
        const cleanPhone = String(p.phone || '').trim();
        const waHtml = cleanWa
          ? `<a href="https://wa.me/${esc(cleanWa)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; background:#1e8e4e; color:#fff; padding:4px 8px; border-radius:6px; font-size:11px; font-weight:700; margin-right:6px;">WhatsApp</a>`
          : '';
        const telHtml = cleanPhone
          ? `<a href="tel:${esc(cleanPhone)}" style="display:inline-block; background:#16161a; color:#fff; padding:4px 8px; border-radius:6px; font-size:11px; font-weight:700; margin-right:6px;">Llamar</a>`
          : '';

        const popupHtml = `
          <div style="min-width:225px; font-family:var(--font-sans);">
            <div style="font-size:11px; font-weight:700; text-transform:uppercase; color:${meta.color};">${esc(meta.label)}</div>
            <strong style="font-size:14px; color:#16161a; display:block; margin:2px 0 6px;">${esc(p.name)}</strong>
            <div style="font-size:12px; margin-bottom:4px;"><strong>Horario:</strong> ${esc(p.schedule)}</div>
            <div style="font-size:12px; margin-bottom:4px;"><strong>Dirección:</strong> ${esc(p.address)}</div>
            <div style="font-size:12px; margin-bottom:8px;"><strong>Tarifa/Ref.:</strong> ${esc(p.price_info)}</div>
            <div style="margin-bottom:6px;">${waHtml}${telHtml}</div>
            <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="font-size:12px; color:#b5531e; font-weight:700;">Abrir en Google Maps &rarr;</a>
          </div>`;

        const marker = window.L.marker([p.lat, p.lng], {
          icon: makePinIcon(meta.color, meta.short)
        }).bindPopup(popupHtml);

        marker.on('click', () => {
          selectPlace(p.id, false);
        });

        marker.addTo(state.localMap);
        state.localMarkersById.set(p.id, marker);
      }
    }
  }

  function selectPlace(id, panMap) {
    state.selectedPlaceId = id;
    document.querySelectorAll('.place-card').forEach((el) => {
      el.classList.toggle('active', Number(el.dataset.placeId) === id);
    });
    const place = state.places.find((p) => p.id === id);
    if (!place) return;

    const card = document.querySelector(`.place-card[data-place-id="${id}"]`);
    if (card && !panMap) {
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    if (hasLeaflet() && state.localMap) {
      const marker = state.localMarkersById.get(id);
      if (marker) {
        if (panMap) {
          state.localMap.setView([place.lat, place.lng], 16, { animate: true });
        }
        marker.openPopup();
      }
    }
  }

  function setCategoryFilter(cat) {
    state.selectedCategory = cat;
    document.querySelectorAll('#categoryFilters .chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.cat === cat);
    });
    renderPlaces();
  }

  function renderFestivities() {
    const grid = document.getElementById('festivitiesGrid');
    const list = state.festivities.filter((f) =>
      state.selectedFestCat === 'all' ? true : f.category === state.selectedFestCat
    );

    grid.innerHTML = list.map((f) => {
      const imgUrl = window.AiquileClient.resolveAsset(f.image_url || 'img/inauguracion-festival.jpg');
      return `
        <article class="fest-card">
          <img class="card-photo" src="${esc(imgUrl)}" alt="${esc(f.title)}" loading="lazy" />
          <div class="fest-body">
            <div>
              <div class="fest-date">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                ${esc(f.date_label)}
              </div>
              <h3>${esc(f.title)}</h3>
              <p>${esc(f.description)}</p>
            </div>
            <div class="fest-footer">
              <div><strong>Lugar:</strong> ${esc(f.location)}</div>
              ${f.highlights ? `<div style="margin-top:0.25rem; color:var(--ink-muted);"><strong>Destacado:</strong> ${esc(f.highlights)}</div>` : ''}
            </div>
          </div>
        </article>`;
    }).join('');
  }

  function renderStories() {
    const grid = document.getElementById('storiesGrid');
    grid.innerHTML = state.stories.map((s) => {
      const imgUrl = window.AiquileClient.resolveAsset(s.image_url || 'img/orquesta-charangos.jpg');
      return `
        <article class="story-card">
          <img class="story-photo" src="${esc(imgUrl)}" alt="${esc(s.title)}" loading="lazy" />
          <div class="story-body">
            <div>
              <div class="story-meta">
                <span class="badge">${esc(s.tag)}</span>
                <span>${esc(s.read_time)}</span>
              </div>
              <h3>${esc(s.title)}</h3>
              <p style="margin:0 0 0.7rem; color:var(--ink-muted); font-size:0.9rem;">${esc(s.summary)}</p>
              ${s.quote ? `<blockquote class="story-quote">${esc(s.quote)}</blockquote>` : ''}
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem;">
              <span style="font-size:0.8rem; color:var(--ink-muted);">${esc(s.author_or_source)}</span>
              <button type="button" class="btn btn-primary btn-sm js-read-story" data-story-id="${s.id}">Leer crónica completa</button>
            </div>
          </div>
        </article>`;
    }).join('');

    grid.querySelectorAll('.js-read-story').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = state.stories.find((item) => item.id === Number(btn.dataset.storyId));
        if (!s) return;
        document.getElementById('storyModalTag').textContent = s.tag;
        document.getElementById('storyModalTitle').textContent = s.title;
        document.getElementById('storyModalMeta').textContent = `${s.author_or_source} · ${s.read_time}`;

        const imgEl = document.getElementById('storyModalImg');
        if (s.image_url) {
          imgEl.src = window.AiquileClient.resolveAsset(s.image_url);
          imgEl.alt = s.title;
          imgEl.style.display = 'block';
        } else {
          imgEl.style.display = 'none';
        }

        const qEl = document.getElementById('storyModalQuote');
        if (s.quote) {
          qEl.textContent = s.quote;
          qEl.style.display = 'block';
        } else {
          qEl.style.display = 'none';
        }
        const paras = String(s.content).split(/\n\n+/).filter(Boolean);
        document.getElementById('storyModalBody').innerHTML = paras.map((p) => `<p style="margin:0;">${esc(p)}</p>`).join('');
        document.getElementById('storyModal').classList.add('open');
      });
    });
  }

  function bindUiEvents() {
    document.querySelectorAll('[data-jump]').forEach((el) => {
      el.addEventListener('click', () => {
        const target = document.querySelector(el.dataset.jump);
        if (el.dataset.filter) {
          setCategoryFilter(el.dataset.filter);
        }
        if (target) {
          target.scrollIntoView({ behavior: 'smooth' });
        }
      });
    });

    document.getElementById('btnUseGps').addEventListener('click', () => {
      if (!navigator.geolocation) {
        alert('Tu navegador no admite geolocalización. Selecciona uno de los puntos rápidos o haz clic en el mapa.');
        return;
      }
      clearPresetActive();
      const btn = document.getElementById('btnUseGps');
      btn.disabled = true;
      btn.textContent = 'Obteniendo ubicación...';
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          btn.disabled = false;
          btn.textContent = 'Usar mi ubicación (GPS)';
          queryRouteHelper(pos.coords.latitude, pos.coords.longitude);
        },
        () => {
          btn.disabled = false;
          btn.textContent = 'Usar mi ubicación (GPS)';
          alert('No se pudo obtener el permiso de GPS. Puedes elegir un punto rápido en Cochabamba o hacer clic en el mapa.');
        },
        { enableHighAccuracy: true, timeout: 7000 }
      );
    });

    document.querySelectorAll('#como-llegar .preset-row .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        clearPresetActive();
        chip.classList.add('active');
        queryRouteHelper(Number(chip.dataset.lat), Number(chip.dataset.lng));
      });
    });

    document.getElementById('placeSearch').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderPlaces();
    });

    document.querySelectorAll('#categoryFilters .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        setCategoryFilter(chip.dataset.cat);
      });
    });

    document.querySelectorAll('#festivityFilters .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('#festivityFilters .chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        state.selectedFestCat = chip.dataset.fcat;
        renderFestivities();
      });
    });

    const modal = document.getElementById('storyModal');
    document.getElementById('closeStoryModal').addEventListener('click', () => modal.classList.remove('open'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.remove('open');
    });
  }

  async function init() {
    bindUiEvents();
    try {
      const data = await window.AiquileClient.bootstrap();
      state.places = data.places || [];
      state.routes = data.routes || [];
      state.festivities = data.festivities || [];
      state.stories = data.stories || [];
      if (data.summary) {
        state.center = data.summary.center || state.center;
        state.cochabambaStop = data.summary.cochabambaStop || state.cochabambaStop;
        document.getElementById('statPlaces').textContent = data.summary.totalPlaces;
        document.getElementById('statFestivities').textContent = data.summary.totalFestivities;
      }
      initMaps();
      renderPlaces();
      renderFestivities();
      renderStories();

      const firstPreset = document.querySelector('#como-llegar .preset-row .chip');
      if (firstPreset) firstPreset.classList.add('active');
      await queryRouteHelper(-17.3936, -66.1570);
    } catch (err) {
      console.error(err);
      document.getElementById('routeHeadline').textContent = 'Error cargando datos del servidor';
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
