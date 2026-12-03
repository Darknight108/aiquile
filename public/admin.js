'use strict';

(function () {
  const PHOTO_OPTIONS = [
    ['img/aiquile-monumento.jpg', 'Monumento al Charango (Plaza)'],
    ['img/luthier-museo.jpg', 'Constructor en Museo del Charango'],
    ['img/feria-charangos.jpg', 'Feria y venta de charangos'],
    ['img/inauguracion-festival.jpg', 'Inauguración del Festival del Charango'],
    ['img/orquesta-charangos.jpg', 'Orquesta de Charangos en Aiquile'],
    ['img/hero-charango-gigante.jpg', 'Teatro al Aire Libre y Charango Gigante'],
    ['img/centro-sucre-campero.jpg', 'Calles Sucre y Campero (Centro)'],
    ['img/calle-aiquile.jpg', 'Calle típica de Aiquile'],
    ['img/gastronomia-aiquile.jpg', 'Gastronomía tradicional aiquileña'],
    ['img/desfile-tradicion.jpg', 'Desfile del Día de la Tradición']
  ];

  const state = {
    user: null,
    activeTab: 'places',
    editingId: null,
    data: {
      places: [],
      routes: [],
      festivities: [],
      stories: []
    },
    pickerMap: null,
    pickerMarker: null
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg, isError = false) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.toggle('error', Boolean(isError));
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  async function checkSession() {
    try {
      const res = await window.AiquileClient.getMe();
      state.user = res.user;
      showDashboard();
      await loadAllData();
    } catch {
      showLogin();
    }
  }

  function showLogin() {
    document.getElementById('loginView').style.display = 'block';
    document.getElementById('dashboardView').style.display = 'none';
    document.getElementById('btnLogout').style.display = 'none';
    document.getElementById('btnResetLocal').style.display = 'none';
  }

  function showDashboard() {
    document.getElementById('loginView').style.display = 'none';
    document.getElementById('dashboardView').style.display = 'block';
    document.getElementById('btnLogout').style.display = 'inline-flex';
    document.getElementById('btnResetLocal').style.display =
      window.AiquileClient.getMode() === 'local' ? 'inline-flex' : 'none';
    document.getElementById('adminIdentity').textContent = state.user.display_name || state.user.username;
  }

  async function loadAllData() {
    const boot = await window.AiquileClient.bootstrap();
    state.data.places = boot.places || [];
    state.data.routes = boot.routes || [];
    state.data.festivities = boot.festivities || [];
    state.data.stories = boot.stories || [];

    document.getElementById('admStatPlaces').textContent = state.data.places.length;
    document.getElementById('admStatRoutes').textContent = state.data.routes.length;
    document.getElementById('admStatFests').textContent = state.data.festivities.length;
    document.getElementById('admStatStories').textContent = state.data.stories.length;

    renderTable();
  }

  function renderTable() {
    const head = document.getElementById('adminTableHead');
    const body = document.getElementById('adminTableBody');
    const tab = state.activeTab;

    if (tab === 'places') {
      head.innerHTML = '<tr><th>Nombre</th><th>Categoría</th><th>Horario de atención</th><th>Contacto directo</th><th>Acciones</th></tr>';
      body.innerHTML = state.data.places.map((p) => {
        const waBadge = p.whatsapp ? `<span class="badge" style="background:var(--sage-soft); color:var(--whatsapp);">WhatsApp: ${esc(p.whatsapp)}</span>` : '';
        const telBadge = p.phone ? `<span class="badge" style="background:var(--cocha-soft); color:var(--cocha);">Tel: ${esc(p.phone)}</span>` : '';
        const contactHtml = (waBadge || telBadge)
          ? `<div style="display:flex; flex-wrap:wrap; gap:4px;">${waBadge}${telBadge}</div>`
          : `<span style="font-size:0.78rem; color:var(--ink-muted);">Sin número directo</span>`;
        return `
          <tr>
            <td><strong>${esc(p.name)}</strong><div style="font-size:0.78rem; color:var(--ink-muted);">${esc(p.address)}</div></td>
            <td><span class="badge badge-${esc(p.category)}">${esc(p.category)}</span></td>
            <td>${esc(p.schedule)}</td>
            <td>${contactHtml}</td>
            <td class="actions-cell">
              <button type="button" class="btn btn-soft btn-sm js-edit" data-id="${p.id}">Editar</button>
              <button type="button" class="btn btn-danger btn-sm js-del" data-id="${p.id}">Eliminar</button>
            </td>
          </tr>`;
      }).join('');
    } else if (tab === 'routes') {
      head.innerHTML = '<tr><th>Origen / Tramo</th><th>Parada</th><th>Vehículo</th><th>Tarifa</th><th>Horarios</th><th>Acciones</th></tr>';
      body.innerHTML = state.data.routes.map((r) => `
        <tr>
          <td><strong>${esc(r.origin_city)}</strong><div style="font-size:0.78rem; color:var(--ink-muted);">${esc(r.duration)}</div></td>
          <td>${esc(r.stop_name)}</td>
          <td>${esc(r.vehicle_type)}</td>
          <td>${esc(r.fare_bob)}</td>
          <td>${esc(r.schedule)}</td>
          <td class="actions-cell">
            <button type="button" class="btn btn-soft btn-sm js-edit" data-id="${r.id}">Editar</button>
            <button type="button" class="btn btn-danger btn-sm js-del" data-id="${r.id}">Eliminar</button>
          </td>
        </tr>`).join('');
    } else if (tab === 'festivities') {
      head.innerHTML = '<tr><th>Festividad</th><th>Fecha</th><th>Categoría</th><th>Ubicación</th><th>Acciones</th></tr>';
      body.innerHTML = state.data.festivities.map((f) => `
        <tr>
          <td><strong>${esc(f.title)}</strong></td>
          <td>${esc(f.date_label)}</td>
          <td><span class="badge">${esc(f.category)}</span></td>
          <td>${esc(f.location)}</td>
          <td class="actions-cell">
            <button type="button" class="btn btn-soft btn-sm js-edit" data-id="${f.id}">Editar</button>
            <button type="button" class="btn btn-danger btn-sm js-del" data-id="${f.id}">Eliminar</button>
          </td>
        </tr>`).join('');
    } else {
      head.innerHTML = '<tr><th>Título</th><th>Etiqueta</th><th>Fuente / Autor</th><th>Lectura</th><th>Acciones</th></tr>';
      body.innerHTML = state.data.stories.map((s) => `
        <tr>
          <td><strong>${esc(s.title)}</strong><div style="font-size:0.78rem; color:var(--ink-muted);">${esc(s.subtitle)}</div></td>
          <td><span class="badge">${esc(s.tag)}</span></td>
          <td>${esc(s.author_or_source)}</td>
          <td>${esc(s.read_time)}</td>
          <td class="actions-cell">
            <button type="button" class="btn btn-soft btn-sm js-edit" data-id="${s.id}">Editar</button>
            <button type="button" class="btn btn-danger btn-sm js-del" data-id="${s.id}">Eliminar</button>
          </td>
        </tr>`).join('');
    }

    body.querySelectorAll('.js-edit').forEach((btn) => {
      btn.addEventListener('click', () => openModal(Number(btn.dataset.id)));
    });
    body.querySelectorAll('.js-del').forEach((btn) => {
      btn.addEventListener('click', () => deleteRecord(Number(btn.dataset.id)));
    });
  }

  function fieldInput(name, label, value = '', full = false, type = 'text', placeholder = '') {
    return `
      <div class="form-group ${full ? 'full' : ''}">
        <label for="f_${name}">${esc(label)}</label>
        <input id="f_${name}" name="${name}" type="${type}" class="input" value="${esc(value)}" placeholder="${esc(placeholder)}" />
      </div>`;
  }

  function fieldSelect(name, label, options, value = '', full = false) {
    const opts = options.map(([v, txt]) =>
      `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(txt)}</option>`
    ).join('');
    return `
      <div class="form-group ${full ? 'full' : ''}">
        <label for="f_${name}">${esc(label)}</label>
        <select id="f_${name}" name="${name}" class="select">${opts}</select>
      </div>`;
  }

  function fieldTextarea(name, label, value = '', rows = 3) {
    return `
      <div class="form-group full">
        <label for="f_${name}">${esc(label)}</label>
        <textarea id="f_${name}" name="${name}" rows="${rows}" class="textarea">${esc(value)}</textarea>
      </div>`;
  }

  function openModal(editId = null) {
    state.editingId = editId;
    const tab = state.activeTab;
    const item = editId ? state.data[tab].find((x) => x.id === editId) : null;
    const fieldsEl = document.getElementById('crudFields');
    const pickerContainer = document.getElementById('pickerContainer');

    const titleMap = {
      places: item ? 'Editar lugar o establecimiento' : 'Nuevo lugar o establecimiento',
      routes: item ? 'Editar ruta de transporte' : 'Nueva ruta de transporte',
      festivities: item ? 'Editar festividad' : 'Nueva festividad',
      stories: item ? 'Editar relato o testimonio' : 'Nuevo relato o testimonio'
    };
    document.getElementById('crudModalTitle').textContent = titleMap[tab];

    if (tab === 'places') {
      const cats = [
        ['museo', 'Museo'], ['plaza', 'Plaza'], ['iglesia', 'Iglesia'],
        ['restaurante', 'Restaurante / Gastronomía'], ['alojamiento', 'Alojamiento / Hotel'],
        ['artesano', 'Artesano / Taller'], ['naturaleza', 'Naturaleza'], ['transporte', 'Parada / Transporte']
      ];
      fieldsEl.innerHTML =
        fieldInput('name', 'Nombre del lugar o establecimiento *', item?.name || '') +
        fieldSelect('category', 'Categoría *', cats, item?.category || 'museo') +
        fieldInput('address', 'Dirección *', item?.address || '', true) +
        fieldInput('schedule', 'Horario de atención *', item?.schedule || '', true) +
        fieldInput('price_info', 'Precio o tarifa referencial', item?.price_info || 'Acceso libre') +
        fieldInput('contact', 'Referencia de contacto', item?.contact || '') +
        fieldInput('phone', 'Teléfono para llamada directa', item?.phone || '', false, 'text', '+59170000000') +
        fieldInput('whatsapp', 'WhatsApp directo (solo dígitos con 591)', item?.whatsapp || '', false, 'text', '59170000000') +
        fieldSelect('image_url', 'Fotografía del establecimiento / lugar', PHOTO_OPTIONS, window.AiquileClient.resolveAsset(item?.image_url || 'img/aiquile-monumento.jpg'), true) +
        fieldInput('lat', 'Latitud *', item?.lat ?? -18.2030, false, 'number') +
        fieldInput('lng', 'Longitud *', item?.lng ?? -65.1795, false, 'number') +
        fieldTextarea('description', 'Descripción comunicacional *', item?.description || '', 3);

      document.getElementById('f_lat').step = 'any';
      document.getElementById('f_lng').step = 'any';
      pickerContainer.style.display = typeof window.L !== 'undefined' ? 'block' : 'none';
    } else if (tab === 'routes') {
      fieldsEl.innerHTML =
        fieldInput('origin_city', 'Ciudad de origen / tramo *', item?.origin_city || 'Cochabamba') +
        fieldInput('vehicle_type', 'Tipo de vehículo *', item?.vehicle_type || 'Minibús / Trufi') +
        fieldInput('stop_name', 'Nombre de la parada *', item?.stop_name || '', true) +
        fieldInput('stop_address', 'Dirección de la parada *', item?.stop_address || '', true) +
        fieldInput('syndicate_name', 'Sindicato u operador', item?.syndicate_name || '') +
        fieldInput('fare_bob', 'Precio del pasaje (Bs) *', item?.fare_bob || 'Bs 35 – Bs 45') +
        fieldInput('duration', 'Duración del viaje *', item?.duration || '3 h 30 min – 4 h') +
        fieldInput('frequency', 'Frecuencia de salidas', item?.frequency || 'Salidas continuas') +
        fieldInput('schedule', 'Horario de atención', item?.schedule || '05:30–19:00', true) +
        fieldInput('stop_lat', 'Latitud parada *', item?.stop_lat ?? -17.4066, false, 'number') +
        fieldInput('stop_lng', 'Longitud parada *', item?.stop_lng ?? -66.1538, false, 'number') +
        fieldTextarea('notes', 'Notas adicionales', item?.notes || '', 2);
      document.getElementById('f_stop_lat').step = 'any';
      document.getElementById('f_stop_lng').step = 'any';
      pickerContainer.style.display = 'none';
    } else if (tab === 'festivities') {
      const fcats = [
        ['cultural', 'Cultural'], ['religiosa', 'Religiosa'],
        ['feria', 'Feria'], ['comunitaria', 'Comunitaria']
      ];
      fieldsEl.innerHTML =
        fieldInput('title', 'Nombre de la festividad *', item?.title || '', true) +
        fieldSelect('category', 'Categoría *', fcats, item?.category || 'cultural') +
        fieldInput('month_num', 'Mes (1–12, o 0 si es semanal) *', item?.month_num ?? 10, false, 'number') +
        fieldInput('date_label', 'Fecha o temporada *', item?.date_label || '', true) +
        fieldInput('location', 'Lugar de realización *', item?.location || '', true) +
        fieldSelect('image_url', 'Fotografía representativa', PHOTO_OPTIONS, window.AiquileClient.resolveAsset(item?.image_url || 'img/inauguracion-festival.jpg'), true) +
        fieldTextarea('description', 'Descripción *', item?.description || '', 3) +
        fieldTextarea('highlights', 'Actividades destacadas / recomendaciones', item?.highlights || '', 2);
      pickerContainer.style.display = 'none';
    } else {
      const tags = [
        ['historia', 'Historia'], ['testimonio', 'Testimonio de artesano'],
        ['gastronomia', 'Gastronomía'], ['patrimonio', 'Patrimonio']
      ];
      fieldsEl.innerHTML =
        fieldInput('title', 'Título del relato *', item?.title || '', true) +
        fieldInput('subtitle', 'Subtítulo *', item?.subtitle || '', true) +
        fieldSelect('tag', 'Etiqueta *', tags, item?.tag || 'testimonio') +
        fieldInput('read_time', 'Tiempo de lectura', item?.read_time || '3 min de lectura') +
        fieldInput('author_or_source', 'Autor / testimonio o fuente *', item?.author_or_source || '', true) +
        fieldSelect('image_url', 'Fotografía editorial', PHOTO_OPTIONS, window.AiquileClient.resolveAsset(item?.image_url || 'img/orquesta-charangos.jpg'), true) +
        fieldTextarea('summary', 'Resumen breve *', item?.summary || '', 2) +
        fieldTextarea('quote', 'Cita destacada del artesano o crónica', item?.quote || '', 2) +
        fieldTextarea('content', 'Texto completo *', item?.content || '', 5);
      pickerContainer.style.display = 'none';
    }

    document.getElementById('crudModal').classList.add('open');

    if (tab === 'places' && typeof window.L !== 'undefined') {
      setTimeout(() => initPickerMap(Number(document.getElementById('f_lat').value), Number(document.getElementById('f_lng').value)), 120);
    }
  }

  function initPickerMap(lat, lng) {
    if (!state.pickerMap) {
      state.pickerMap = window.L.map('pickerMap').setView([lat, lng], 15);
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap'
      }).addTo(state.pickerMap);
      state.pickerMarker = window.L.marker([lat, lng]).addTo(state.pickerMap);
      state.pickerMap.on('click', (e) => {
        const newLat = Number(e.latlng.lat.toFixed(5));
        const newLng = Number(e.latlng.lng.toFixed(5));
        document.getElementById('f_lat').value = newLat;
        document.getElementById('f_lng').value = newLng;
        state.pickerMarker.setLatLng([newLat, newLng]);
      });
    } else {
      state.pickerMap.invalidateSize();
      state.pickerMap.setView([lat, lng], 15);
      state.pickerMarker.setLatLng([lat, lng]);
    }
  }

  async function saveModal(e) {
    e.preventDefault();
    const form = e.target;
    const payload = {};
    new FormData(form).forEach((val, key) => {
      payload[key] = val;
    });

    try {
      if (state.editingId) {
        await window.AiquileClient.updateItem(state.activeTab, state.editingId, payload);
      } else {
        await window.AiquileClient.createItem(state.activeTab, payload);
      }
      document.getElementById('crudModal').classList.remove('open');
      showToast(state.editingId ? 'Registro actualizado correctamente.' : 'Registro creado correctamente.');
      await loadAllData();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function deleteRecord(id) {
    if (!confirm('¿Deseas eliminar este registro de forma permanente?')) return;
    try {
      await window.AiquileClient.deleteItem(state.activeTab, id);
      showToast('Registro eliminado.');
      await loadAllData();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function bindEvents() {
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('loginError');
      errBox.style.display = 'none';
      const username = document.getElementById('loginUser').value.trim();
      const password = document.getElementById('loginPass').value;

      try {
        const res = await window.AiquileClient.login(username, password);
        state.user = res.user;
        showDashboard();
        await loadAllData();
        showToast('Sesión iniciada.');
      } catch (err) {
        errBox.textContent = err.message;
        errBox.style.display = 'block';
      }
    });

    document.getElementById('btnLogout').addEventListener('click', async () => {
      await window.AiquileClient.logout();
      state.user = null;
      showLogin();
      showToast('Sesión cerrada.');
    });

    document.getElementById('btnResetLocal').addEventListener('click', async () => {
      if (!confirm('¿Restaurar los datos iniciales de demostración en este navegador?')) return;
      window.AiquileClient.resetLocalData();
      await loadAllData();
      showToast('Datos de demostración restaurados.');
    });

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.activeTab = btn.dataset.tab;
        renderTable();
      });
    });

    document.getElementById('btnAddNew').addEventListener('click', () => openModal(null));
    document.getElementById('closeCrudModal').addEventListener('click', () => document.getElementById('crudModal').classList.remove('open'));
    document.getElementById('cancelCrudModal').addEventListener('click', () => document.getElementById('crudModal').classList.remove('open'));
    document.getElementById('crudForm').addEventListener('submit', saveModal);
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    checkSession();
  });
})();
