# Visita Aiquile · Portal de Comunicación Digital Turística y Cultural

Prototipo funcional en soporte web desarrollado para el proyecto de **Seminario 1 — Carrera de Comunicación Social**, enfocado en el municipio de **Aiquile** (*Cuna y Capital Nacional del Charango*, provincia Campero, Cochabamba, Bolivia).

---

## Dos formas de abrir el sistema (sin instalar programas)

### 1. Enlace web en GitHub Pages (sin descargar nada)
El sistema detecta automáticamente cuando corre en **GitHub Pages** (`https://darknight108.github.io/aiquile/`) y funciona al 100 % desde el navegador (con las 10 fotografías reales de Aiquile, mapa interactivo, módulo «¿Cómo llegar?», contacto directo por WhatsApp/llamada, calendario de festividades, relatos del charango y panel administrador guardado en el navegador).

### 2. Paquete portable en Windows (con base de datos SQLite local)
Si usas el paquete `Sistema_Aiquile_Portable.zip`:
1. Descomprime la carpeta en cualquier lugar de tu laptop.
2. Haz doble clic en **`INICIAR_SISTEMA.bat`**.
3. Se abrirá automáticamente `http://localhost:3000` (el ejecutable `runtime\node.exe` ya viene incluido; no requiere instalar nada).

---

## Credenciales del Panel Administrador

- **Ruta:** `admin.html` (botón **Panel Admin** arriba a la derecha)
- **Usuario:** `admin`
- **Contraseña:** `aiquile2026`

Desde el panel administrador puedes **crear, editar y eliminar**:
- **Lugares y Horarios** (museos, plazas, iglesias, restaurantes, hoteles, talleres de artesanos, naturaleza y paradas, incluyendo teléfono, WhatsApp directo, fotografía y selector de coordenadas en el mapa).
- **Transporte y Pasajes** (paradas en Cochabamba y Aiquile, tipos de vehículo, sindicatos, tarifas en bolivianos, frecuencias y duración).
- **Calendario de Festividades**.
- **Relatos y Testimonios**.
