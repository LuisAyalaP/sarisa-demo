# SARISA — demo temporal del sitio

Exportación estática de las pantallas finales (página 4 «FINAL · Red Hat») del proyecto en Claude Design. Es solo una muestra: no está indexada en buscadores (`noindex` + `robots.txt`).

## Ver en local

```bash
python3 -m http.server 8000
# abrir http://localhost:8000
```

Ábrelo con un servidor; si haces doble clic en el `.html` puede que el video y algunas rutas no carguen.

## Publicar en GitHub Pages

1. Sube el contenido de esta carpeta a la raíz de un repositorio.
2. En el repositorio: **Settings → Pages → Deploy from a branch**, rama `main`, carpeta `/ (root)`.
3. La URL queda como `https://<usuario>.github.io/<repositorio>/`.

## Cómo está armado

- Cada pantalla existe en 3 tamaños: `pagina.html` (escritorio), `pagina-tablet.html` y `pagina-mobile.html`. Al abrir cualquiera, un script elige la versión según el ancho de la ventana (≤600 px móvil, ≤960 px tablet). Agrega `?nr` a la URL para desactivar ese cambio automático (útil para revisar un tamaño específico).
- `assets/js/dc-lite.js`: runtime mínimo que reproduce el comportamiento de las plantillas de Claude Design (menú, megamenú, header sólido al hacer scroll, filtros, formularios, animaciones).
- `assets/css/fonts.css` + `assets/fonts/`: Red Hat Text, Red Hat Display y Material Symbols Rounded alojadas localmente (sin Google Fonts).
- `assets/img/`, `assets/video/`: imágenes y video del sitio.

## Pendientes conocidos (contenido)

- Los PDF de **Recursos** (`docs/*.pdf`) y el **Catálogo 2026** (`Sarisa-Catalogo-2026.pdf`) aún no existen: esos enlaces dan 404 hasta que SARISA entregue los archivos.
- El selector **ES / EN** apunta a `#`; la versión en inglés se hará aparte.
- Los formularios solo muestran el mensaje de confirmación; no envían datos a ningún lado.
- Los textos entre corchetes amarillos son datos por confirmar con SARISA.

No incluye: Block Curvo (no publicar), la variante aislada de Tablet Therm ni los estados vacíos de Proyectos, Recursos y Evento.

## Licencias de tipografías

Red Hat Text / Red Hat Display: SIL Open Font License 1.1. Material Symbols: Apache 2.0. Ver `assets/fonts/LICENSE-*`.
