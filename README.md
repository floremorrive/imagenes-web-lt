# Imágenes para la web — La Tribuna

Versión web del proceso `ProcesarLT.py` + `renombrar_imagenesLT.py`.

**Paso 1. Generar.** Hasta 6 fotos. Cada una se recorta a 1800×1105, recibe las dos texturas, el logo abajo a la derecha (margen 40 px) y el crédito abajo a la izquierda (Arial 26, fondo negro 50 %). Se exporta en WebP con la calidad más alta que deja el archivo en 100 KB o menos. Salen como `1.webp` … `6.webp`.

**Paso 2. Renombrar.** Se escribe o se pega el slug de cada imagen (las dos columnas del Excel o solo los slugs en orden). El slug se limpia igual que en el script: minúsculas, sin tildes y con guiones. Se guarda directo en la carpeta `Imagenes-subirLT` de Drive (Chrome o Edge) o se descarga un ZIP. Se pueden agregar otras imágenes hechas aparte para renombrarlas también.

Las imágenes generadas y los slugs quedan guardados en el navegador hasta pulsar "Empezar de nuevo".

Sin build: `index.html`, `css/`, `js/`, `assets/`. Publicar = `git push`.
