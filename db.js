'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'aiquile.db');
const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, originalHex] = stored.split(':');
  const candidate = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (candidate.length !== original.length) return false;
  return crypto.timingSafeEqual(candidate, original);
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      display_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS places (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      address TEXT NOT NULL,
      schedule TEXT NOT NULL,
      price_info TEXT NOT NULL DEFAULT 'Ingreso libre',
      contact TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      whatsapp TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      featured INTEGER NOT NULL DEFAULT 0,
      verified INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transport_routes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      origin_city TEXT NOT NULL,
      stop_name TEXT NOT NULL,
      stop_address TEXT NOT NULL,
      stop_lat REAL NOT NULL,
      stop_lng REAL NOT NULL,
      vehicle_type TEXT NOT NULL,
      syndicate_name TEXT NOT NULL,
      fare_bob TEXT NOT NULL,
      duration TEXT NOT NULL,
      frequency TEXT NOT NULL,
      schedule TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS festivities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      month_num INTEGER NOT NULL,
      date_label TEXT NOT NULL,
      category TEXT NOT NULL,
      location TEXT NOT NULL,
      description TEXT NOT NULL,
      highlights TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      tag TEXT NOT NULL,
      author_or_source TEXT NOT NULL,
      read_time TEXT NOT NULL,
      summary TEXT NOT NULL,
      content TEXT NOT NULL,
      quote TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function ensureColumns() {
  const hasColumn = (table, col) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all();
    return cols.some((c) => c.name === col);
  };

  if (!hasColumn('places', 'phone')) {
    db.exec("ALTER TABLE places ADD COLUMN phone TEXT NOT NULL DEFAULT ''");
  }
  if (!hasColumn('places', 'whatsapp')) {
    db.exec("ALTER TABLE places ADD COLUMN whatsapp TEXT NOT NULL DEFAULT ''");
  }
  if (!hasColumn('places', 'image_url')) {
    db.exec("ALTER TABLE places ADD COLUMN image_url TEXT NOT NULL DEFAULT ''");
  }
  if (!hasColumn('festivities', 'image_url')) {
    db.exec("ALTER TABLE festivities ADD COLUMN image_url TEXT NOT NULL DEFAULT ''");
  }
  if (!hasColumn('stories', 'image_url')) {
    db.exec("ALTER TABLE stories ADD COLUMN image_url TEXT NOT NULL DEFAULT ''");
  }
}

function seedIfEmpty() {
  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (userCount === 0) {
    db.prepare(`
      INSERT INTO users (username, password_hash, role, display_name)
      VALUES (?, ?, 'admin', ?)
    `).run('admin', hashPassword('aiquile2026'), 'Unidad de Comunicación y Turismo — Aiquile');
  }

  const placeCount = db.prepare('SELECT COUNT(*) AS c FROM places').get().c;
  if (placeCount === 0) {
    const insertPlace = db.prepare(`
      INSERT INTO places (name, category, description, address, schedule, price_info, contact, phone, whatsapp, image_url, lat, lng, featured, verified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const places = [
      [
        'Museo Nacional del Charango y Arqueología Regional',
        'museo',
        'Inaugurado en 1999, resguarda cerca de 400 piezas entre charangos premiados en los festivales históricos, miniaturas talladas y una sala arqueológica de las culturas Omereque, Mojocoya y Yampara.',
        'Frente a la Plaza Principal Zenón Delgadillo, zona central',
        'Lun a Vie: 08:30–12:00 y 14:30–18:00 (Fines de semana y ferias: confirmar apertura con el GAM)',
        'Tarifa referencial municipal (consultar en ingreso)',
        '+591 4 4343537 (GAM Aiquile)',
        '+59144343537',
        '',
        '/img/luthier-museo.jpg',
        -18.2014,
        -65.1783,
        1,
        1
      ],
      [
        'Plaza Principal Zenón Delgadillo y Monumento al Charango',
        'plaza',
        'Corazón urbano y cultural de Aiquile. Destaca el monumento gigante en forma de charango en homenaje a la identidad luthier del municipio y es punto de encuentro durante ferias y celebraciones.',
        'Centro urbano de Aiquile (Plaza 20 de Diciembre / Zenón Delgadillo)',
        'Acceso libre las 24 horas',
        'Acceso gratuito',
        'Espacio público municipal',
        '+59144343537',
        '',
        '/img/aiquile-monumento.jpg',
        -18.2030,
        -65.1795,
        1,
        1
      ],
      [
        'Catedral / Iglesia de San Pedro',
        'iglesia',
        'Templo principal del municipio reconstruido tras el terremoto de mayo de 1998. Conserva tallados en madera y alberga a la Virgen de la Candelaria, patrona venerada cada mes de febrero.',
        'Centro histórico, a ~220 m al norte del Museo del Charango',
        'Mañanas y horarios de misa (confirmar horarios parroquiales en sitio)',
        'Acceso libre',
        'Prelatura Territorial de Aiquile',
        '',
        '',
        '/img/centro-sucre-campero.jpg',
        -18.1995,
        -65.1786,
        1,
        1
      ],
      [
        'Mercado Modelo y Comedores de Uchuku Aiquileño',
        'restaurante',
        'Punto central de abasto y gastronomía tradicional del valle. Ideal para degustar el uchuku aiquileño (ají, papa, arroz, chuño, maní, lengua o pollo y plátano frito), pastel de queso y jigote.',
        'Inmediaciones del Mercado Modelo, zona central',
        'Todos los días: 07:00–19:00 (mayor oferta gastronómica los domingos)',
        'Platos desde Bs 20 – Bs 35 (referencial)',
        'Atención directa en puestos',
        '',
        '',
        '/img/gastronomia-aiquile.jpg',
        -18.2042,
        -65.1806,
        1,
        1
      ],
      [
        'Pensiones y Comedores de la Plaza Principal',
        'restaurante',
        'Comedores familiares y pensiones ubicadas alrededor de la Plaza Zenón Delgadillo que ofrecen almuerzos completos, comida valluna y refrigerios para visitantes.',
        'Alrededores de Plaza Zenón Delgadillo, Aiquile',
        'Lun a Dom: 08:00–15:00 y 18:00–21:00 (referencial)',
        'Almuerzos desde Bs 18 – Bs 30 (referencial)',
        'Atención directa en local',
        '',
        '',
        '/img/gastronomia-aiquile.jpg',
        -18.2027,
        -65.1791,
        0,
        0
      ],
      [
        'Isla Hotel',
        'alojamiento',
        'Hospedaje referente en la localidad con jardín, terraza, restaurante y bar propios. Alternativa recomendada para estadías familiares o visitas durante eventos culturales.',
        'Zona urbana de Aiquile',
        'Recepción 24 horas',
        'Consultar tarifa vigente por habitación',
        '+591 67597624',
        '+59167597624',
        '59167597624',
        '/img/calle-aiquile.jpg',
        -18.2050,
        -65.1818,
        1,
        1
      ],
      [
        'Hotel Aiquile',
        'alojamiento',
        'Alojamiento tradicional situado en el sector céntrico, próximo a oficinas públicas y a pasos del Museo Nacional del Charango.',
        'Sector céntrico, próximo al Museo del Charango',
        'Atención continua (reservar con anticipación en octubre–noviembre)',
        'Consultar tarifa en recepción',
        'Información turística GAM: +591 4 4343537',
        '+59144343537',
        '',
        '/img/centro-sucre-campero.jpg',
        -18.2019,
        -65.1788,
        0,
        1
      ],
      [
        'Hostales y Residenciales Céntricos',
        'alojamiento',
        'Conjunto de hostales y alojamientos familiares económicos (como Quinta del Sur, Hostal Rosita y Hostal Plaza) distribuidos entre la plaza central y la Av. Bolívar.',
        'Sector plaza principal y Av. Bolívar',
        'Recepción diurna y nocturna (alta demanda durante la Feria del Charango)',
        'Tarifas económicas por noche (confirmar en temporada alta)',
        'Información turística GAM: +591 4 4343537',
        '+59144343537',
        '',
        '/img/calle-aiquile.jpg',
        -18.2038,
        -65.1799,
        0,
        0
      ],
      [
        'Casa de la Cultura y Talleres de Maestros Luthiers',
        'artesano',
        'Espacio de enlace cultural donde el visitante puede coordinar visitas a los talleres familiares de constructores de charangos elaborados en madera de naranjillo y otras maderas selectas.',
        'Calle Sucre s/n y alrededores del centro urbano',
        'Lun a Vie: 08:30–12:00 y 14:30–18:00',
        'Visita informativa libre / compra directa con artesanos',
        '+591 4 4343537 (Casa de la Cultura / GAM)',
        '+59144343537',
        '',
        '/img/feria-charangos.jpg',
        -18.2022,
        -65.1785,
        1,
        1
      ],
      [
        'Parada Interprovincial de Retorno (Av. Bolívar y Terán)',
        'transporte',
        'Punto de abordaje en Aiquile para minibuses y flotas de retorno hacia la ciudad de Cochabamba y municipios vecinos del Cono Sur.',
        'Av. Bolívar esq. calle Terán, Aiquile',
        'Salidas diarias: 04:30–18:30 (frecuencia sujeta a demanda)',
        'Pasaje referencial Bs 35 – Bs 45',
        'Sindicatos de transporte interprovincial',
        '',
        '',
        '/img/centro-sucre-campero.jpg',
        -18.2058,
        -65.1825,
        1,
        1
      ],
      [
        'Aguas Termales de Katariri',
        'naturaleza',
        'Atractivo natural en las cercanías del municipio, valorado por sus pozas termales y paisaje de valles mesotérmicos del Cono Sur cochabambino.',
        'Sector Katariri, entorno rural de Aiquile',
        'Horario diurno recomendado: 07:00–17:00',
        'Ingreso popular / consultar transporte local',
        'Unidad de Turismo GAM Aiquile',
        '+59144343537',
        '',
        '/img/hero-charango-gigante.jpg',
        -18.2320,
        -65.1610,
        0,
        1
      ],
      [
        'Árbol Gomero Tricentenario de Zamora',
        'naturaleza',
        'Ejemplar vegetal histórico con más de tres siglos de antigüedad que forma parte del patrimonio natural y paisajístico emblemático de Aiquile.',
        'Sector Zamora, área urbana-periférica de Aiquile',
        'Acceso libre en horario diurno',
        'Acceso gratuito',
        'Patrimonio natural municipal',
        '',
        '',
        '/img/aiquile-monumento.jpg',
        -18.1980,
        -65.1840,
        0,
        1
      ]
    ];
    for (const p of places) {
      insertPlace.run(...p);
    }
  }

  const routeCount = db.prepare('SELECT COUNT(*) AS c FROM transport_routes').get().c;
  if (routeCount === 0) {
    const insertRoute = db.prepare(`
      INSERT INTO transport_routes (
        origin_city, stop_name, stop_address, stop_lat, stop_lng,
        vehicle_type, syndicate_name, fare_bob, duration, frequency, schedule, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertRoute.run(
      'Cochabamba',
      'Parada Cono Sur — Av. República y calle Mairana',
      'Av. República y calle Mairana (zona sudeste de la ciudad de Cochabamba)',
      -17.4066,
      -66.1538,
      'Minibús / Trufi interprovincial',
      'Sindicatos de Transporte hacia el Cono Sur (Aiquile)',
      'Bs 35 – Bs 45 (referencial; verificar tarifa vigente antes de abordar)',
      '3 h 30 min – 4 h (aprox. 195–218 km carretera asfaltada)',
      'Salidas continuas al completar cupo',
      'Todos los días: 05:30–19:00',
      'Ruta más rápida y directa desde Cochabamba. Durante la Feria del Charango se habilitan frecuencias extraordinarias.'
    );

    insertRoute.run(
      'Cochabamba',
      'Parada Cono Sur — Av. República y calle Mairana',
      'Av. República y calle Mairana (ciudad de Cochabamba)',
      -17.4066,
      -66.1538,
      'Flota / Bus interprovincial',
      'Operadores de transporte de pasajeros al Cono Sur',
      'Bs 30 – Bs 40 (referencial)',
      '4 h – 4 h 30 min',
      'Salidas programadas mañana y noche',
      'Consultar horarios diarios en boleterías de la parada',
      'Alternativa cómoda si viajas con equipaje amplio o instrumentos musicales.'
    );

    insertRoute.run(
      'Aiquile (Retorno a Cochabamba)',
      'Parada Av. Bolívar y calle Terán',
      'Av. Bolívar y calle Terán, zona céntrica de Aiquile',
      -18.2058,
      -65.1825,
      'Minibús y Flota de retorno',
      'Transporte interprovincial Aiquile – Cochabamba',
      'Bs 35 – Bs 45 (referencial)',
      '3 h 30 min – 4 h',
      'Salidas escalonadas durante el día',
      'Todos los días: 04:30–18:30',
      'Se recomienda reservar asiento con antelación los domingos de feria y al cierre del Festival del Charango.'
    );
  }

  const festCount = db.prepare('SELECT COUNT(*) AS c FROM festivities').get().c;
  if (festCount === 0) {
    const insertFest = db.prepare(`
      INSERT INTO festivities (title, month_num, date_label, category, location, description, highlights, image_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const fests = [
      [
        'Festividad de la Virgen de la Candelaria',
        2,
        '2 de febrero (principios de febrero)',
        'religiosa',
        'Catedral de San Pedro y Plaza Zenón Delgadillo',
        'Celebración patronal y devocional que reúne a familias locales, fraternidades y visitantes del Cono Sur con misas, procesiones, música tradicional y gastronomía típica.',
        'Misa central y procesión; encuentro comunitario en la plaza principal.',
        '/img/centro-sucre-campero.jpg'
      ],
      [
        "Ceremonia de la K'illpada y Carnavales del Valle",
        2,
        'Febrero – marzo (calendario móvil)',
        'comunitaria',
        'Comunidades rurales y Ayllus del municipio',
        'Práctica cultural ancestral de marcado ritual del ganado acompañada de ch’alla, coplas, danzas tradicionales y música de charango en las comunidades vallunas.',
        "Ritual ancestral de la K'illpada; vestimenta tradicional y coplas.",
        '/img/desfile-tradicion.jpg'
      ],
      [
        'Conmemoración Histórica y Resiliencia de Aiquile',
        5,
        '22 de mayo',
        'cultural',
        'Plaza Principal y centro urbano de Aiquile',
        'Jornada de memoria colectiva en homenaje a las víctimas y a la reconstrucción del municipio tras el sismo de 1998, resaltando la solidaridad y la preservación del patrimonio.',
        'Actos cívicos, memoria fotográfica y actividades culturales.',
        '/img/aiquile-monumento.jpg'
      ],
      [
        'Fiesta Patronal de San Pedro',
        6,
        '29 de junio',
        'religiosa',
        'Iglesia de San Pedro y entorno urbano',
        'Celebración religiosa en honor a San Pedro Apóstol, santo patrono de la parroquia central, con actividades litúrgicas, feria barrial y música folklórica.',
        'Celebración litúrgica y encuentro de bandas y conjuntos locales.',
        '/img/calle-aiquile.jpg'
      ],
      [
        'Feria y Festival Nacional e Internacional del Charango',
        10,
        'Finales de octubre / principios de noviembre (confirmar convocatoria anual GAM)',
        'cultural',
        'Teatro al Aire Libre Walter Camacho, Plaza Principal y Museo del Charango',
        'Evento emblemático declarado Patrimonio Oral e Intangible de Bolivia. Convoca a más de 15.000 visitantes, delegaciones nacionales y extranjeras, concursos de intérpretes y feria de maestros constructores.',
        'Concurso de luthiers (Charango de Oro); categorías infantil, juvenil y mayores; peñas folklóricas; reservar hospedaje con anticipación.',
        '/img/inauguracion-festival.jpg'
      ],
      [
        'Feria Dominical Tradicional y Gastronómica',
        0,
        'Todos los domingos del año',
        'feria',
        'Mercado Modelo y calles céntricas',
        'Feria comercial, agropecuaria y gastronómica semanal donde productores de comunidades vecinas intercambian cosechas y los visitantes degustan platos típicos del valle.',
        'Degustación de uchuku aiquileño, pastel de queso, jigote y productos agrícolas.',
        '/img/gastronomia-aiquile.jpg'
      ]
    ];
    for (const f of fests) {
      insertFest.run(...f);
    }
  }

  const storyCount = db.prepare('SELECT COUNT(*) AS c FROM stories').get().c;
  if (storyCount === 0) {
    const insertStory = db.prepare(`
      INSERT INTO stories (title, subtitle, tag, author_or_source, read_time, summary, content, quote, image_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const stories = [
      [
        'Aiquile, Capital Nacional del Charango: historia y memoria viva',
        'Por qué un municipio del Cono Sur cochabambino se convirtió en referente mundial del instrumento andino.',
        'historia',
        'Archivo Cultural y Turismo — Aiquile',
        '4 min de lectura',
        'Desde la creación de la Feria y Festival del Charango hasta su declaratoria como Patrimonio Oral e Intangible de Bolivia, Aiquile construyó una identidad cultural sostenida por músicos, familias y maestros constructores.',
        'En el corazón del Cono Sur de Cochabamba, a 2.225 metros de altitud, Aiquile es reconocida oficialmente como la Cuna y Capital Nacional del Charango.\n\nSu festival anual, que reúne a más de un centenar de intérpretes y a miles de visitantes en cada edición, nació para preservar y proyectar la maestría de los constructores e intérpretes locales. Tras el terremoto de mayo de 1998, la inauguración del Museo Nacional del Charango en 1999 simbolizó la reconstrucción espiritual y cultural del pueblo.\n\nHoy, recorrer sus calles fuera de la temporada de festival permite descubrir esa historia con calma: observar los cerca de 400 instrumentos exhibidos en el museo, admirar el monumento en la Plaza Zenón Delgadillo y dialogar con las familias que mantienen vivo el sonido de cinco órdenes dobles.',
        '«El charango en Aiquile no es solo un recuerdo turístico: es un lenguaje heredado que une a generaciones enteras.»',
        '/img/orquesta-charangos.jpg'
      ],
      [
        'El oficio de los maestros luthiers: madera de naranjillo y tradición familiar',
        'El proceso artesanal detrás de cada caja de resonancia tallada a mano en los talleres de Aiquile.',
        'testimonio',
        'Sistematización comunicacional de talleres locales',
        '3 min de lectura',
        'En los talleres del centro urbano y comunidades aledañas, los constructores de charangos seleccionan maderas estacionadas, tallan el brazo de una sola pieza y afinan cada clavijero según el oído y la exigencia del músico.',
        'Detrás de cada charango premiado en la Feria Nacional hay semanas de secado de madera, tallado manual con gubias y calibración acústica. Los maestros luthiers de Aiquile utilizan maderas tradicionales como el naranjillo y otras especies nobles para lograr timbres brillantes y equilibrados.\n\nA diferencia de los instrumentos producidos en serie, cada pieza lleva la huella de su constructor: incrustaciones minuciosas, tallados figurativos en la tapa posterior o formatos miniatura que sorprenden por su precisión.\n\nEste espacio del portal está preparado para incorporar entrevistas en audio, video y fichas de contacto directo conforme se complete el relevamiento con la Asociación de Charanguistas y los talleres del municipio.',
        '«Cada madera tiene su propio canto; el trabajo del constructor es escucharlo antes de dar el primer corte.»',
        '/img/luthier-museo.jpg'
      ],
      [
        'Uchuku aiquileño y tradición culinaria del valle',
        'Sabores ceremoniales y festivos que resumen la agricultura y hospitalidad del Cono Sur.',
        'gastronomia',
        'Crónica gastronómica regional',
        '3 min de lectura',
        'Quien llega a Aiquile un domingo de feria o durante sus celebraciones patronales encuentra en el uchuku aiquileño, el pastel de queso con jigote y el coco fresco una expresión viva de la mesa regional.',
        'El uchuku aiquileño combina preparaciones tradicionales servidas en un mismo plato generoso: papa imilla, arroz, chuño cocido, maní molido, carne y lengua de res o pollo, coronados con plátano frito y salsas de ají colorado y amarillo.\n\nJunto al uchuku, las ferias y celebraciones locales destacan especialidades tradicionales como el pastel de queso y jigote acompañado de coco fresco o bebidas de maíz como la chicha qulli.\n\nDocumentar dónde probarlos, en qué horarios y cómo contactar directamente con comedores y pensiones forma parte esencial de orientar al visitante desde una mirada comunicacional integral.',
        '«Viajar a Aiquile también es sentarse alrededor del mercado dominical y compartir un plato tradicional recién servido.»',
        '/img/gastronomia-aiquile.jpg'
      ],
      [
        "Ayllu Ch'aquí Mayu y los caminos del Cono Sur cochabambino",
        'Turismo comunitario, textilería ancestral y naturaleza más allá del centro urbano.',
        'patrimonio',
        'Crónica territorial del Cono Sur',
        '4 min de lectura',
        'Además del circuito urbano del charango, Aiquile articula experiencias rurales y paisajísticas junto a comunidades quechuas, aguas termales y rutas integradas con Mizque y Omereque.',
        'A unos 30 kilómetros de la localidad de Aiquile, el Ayllu Ch’aquí Mayu (Río Seco) ha abierto sus puertas al turismo comunitario para compartir técnicas ancestrales de textilería hilada con husos tradicionales, vestimenta típica multicolor y formas de organización comunitaria preservadas en el tiempo.\n\nEn el entorno cercano también destacan las aguas termales de Katariri, el Árbol Gomero Tricentenario de Zamora y formaciones geológicas de la región, conformando un corredor cultural y natural ideal para estadías de fin de semana.\n\nIntegrar estos destinos en un mismo relato digital permite que el visitante no limite su viaje únicamente a las noches del festival de octubre.',
        '«Cuando la información se organiza con sentido territorial, un viaje de paso se transforma en una experiencia cultural completa.»',
        '/img/desfile-tradicion.jpg'
      ]
    ];
    for (const s of stories) {
      insertStory.run(...s);
    }
  }
}

function backfillMediaAndContacts() {
  const placeBackfill = [
    ['Museo Nacional del Charango y Arqueología Regional', '+59144343537', '', '/img/luthier-museo.jpg'],
    ['Plaza Principal Zenón Delgadillo y Monumento al Charango', '+59144343537', '', '/img/aiquile-monumento.jpg'],
    ['Catedral / Iglesia de San Pedro', '', '', '/img/centro-sucre-campero.jpg'],
    ['Mercado Modelo y Comedores de Uchuku Aiquileño', '', '', '/img/gastronomia-aiquile.jpg'],
    ['Pensiones y Comedores de la Plaza Principal', '', '', '/img/gastronomia-aiquile.jpg'],
    ['Isla Hotel', '+59167597624', '59167597624', '/img/calle-aiquile.jpg'],
    ['Hotel Aiquile', '+59144343537', '', '/img/centro-sucre-campero.jpg'],
    ['Hostales y Residenciales Céntricos', '+59144343537', '', '/img/calle-aiquile.jpg'],
    ['Casa de la Cultura y Talleres de Maestros Luthiers', '+59144343537', '', '/img/feria-charangos.jpg'],
    ['Parada Interprovincial de Retorno (Av. Bolívar y Terán)', '', '', '/img/centro-sucre-campero.jpg'],
    ['Aguas Termales de Katariri', '+59144343537', '', '/img/hero-charango-gigante.jpg'],
    ['Árbol Gomero Tricentenario de Zamora', '', '', '/img/aiquile-monumento.jpg']
  ];
  const updPlace = db.prepare(`
    UPDATE places
    SET
      phone = CASE WHEN phone = '' THEN ? ELSE phone END,
      whatsapp = CASE WHEN whatsapp = '' THEN ? ELSE whatsapp END,
      image_url = CASE WHEN image_url = '' THEN ? ELSE image_url END
    WHERE name = ?
  `);
  for (const [name, phone, wa, img] of placeBackfill) {
    updPlace.run(phone, wa, img, name);
  }

  db.exec(`
    UPDATE places SET image_url = CASE category
      WHEN 'museo' THEN '/img/luthier-museo.jpg'
      WHEN 'plaza' THEN '/img/aiquile-monumento.jpg'
      WHEN 'iglesia' THEN '/img/centro-sucre-campero.jpg'
      WHEN 'restaurante' THEN '/img/gastronomia-aiquile.jpg'
      WHEN 'alojamiento' THEN '/img/calle-aiquile.jpg'
      WHEN 'artesano' THEN '/img/feria-charangos.jpg'
      WHEN 'naturaleza' THEN '/img/hero-charango-gigante.jpg'
      WHEN 'transporte' THEN '/img/centro-sucre-campero.jpg'
      ELSE '/img/aiquile-monumento.jpg'
    END
    WHERE image_url = '';
  `);

  const festBackfill = [
    ['Festividad de la Virgen de la Candelaria', '/img/centro-sucre-campero.jpg'],
    ["Ceremonia de la K'illpada y Carnavales del Valle", '/img/desfile-tradicion.jpg'],
    ['Conmemoración Histórica y Resiliencia de Aiquile', '/img/aiquile-monumento.jpg'],
    ['Fiesta Patronal de San Pedro', '/img/calle-aiquile.jpg'],
    ['Feria y Festival Nacional e Internacional del Charango', '/img/inauguracion-festival.jpg'],
    ['Feria Dominical Tradicional y Gastronómica', '/img/gastronomia-aiquile.jpg']
  ];
  const updFest = db.prepare("UPDATE festivities SET image_url = ? WHERE title = ? AND image_url = ''");
  for (const [title, img] of festBackfill) {
    updFest.run(img, title);
  }

  const storyBackfill = [
    ['Aiquile, Capital Nacional del Charango: historia y memoria viva', '/img/orquesta-charangos.jpg'],
    ['El oficio de los maestros luthiers: madera de naranjillo y tradición familiar', '/img/luthier-museo.jpg'],
    ['Uchuku aiquileño: identidad y sabor en la mesa del Cono Sur', '/img/gastronomia-aiquile.jpg'],
    ['Uchuku aiquileño y tradición culinaria del valle', '/img/gastronomia-aiquile.jpg'],
    ["Ayllu Ch'aquí Mayu y los caminos del Cono Sur cochabambino", '/img/desfile-tradicion.jpg']
  ];
  const updStory = db.prepare("UPDATE stories SET image_url = ? WHERE title = ? AND image_url = ''");
  for (const [title, img] of storyBackfill) {
    updStory.run(img, title);
  }
}

initSchema();
ensureColumns();
seedIfEmpty();
backfillMediaAndContacts();

module.exports = {
  db,
  DB_PATH,
  hashPassword,
  verifyPassword
};
