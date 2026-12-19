// Imágenes para la web — La Tribuna
// Paso 1: foto -> recorte 1800×1105 -> textura 1 -> textura 2 -> logo -> crédito -> WebP de 100 KB o menos.
// Paso 2: renombra las imágenes con los slugs y las guarda en la carpeta de Drive o en un ZIP.

const W = 1800;
const H = 1105;
const MAX_BYTES = 100 * 1024;
const Q_MAX = 85;
const Q_MIN = 15;
const NUM_SLOTS = 6;

const LOGO_MARGEN = 40;
const CREDITO_MARGEN = 20;
const CREDITO_FUENTE = '26px Arial, "Liberation Sans", Helvetica, sans-serif';

const RESERVADOS = new Set(['con', 'prn', 'aux', 'nul',
  ...Array.from({ length: 9 }, (_, i) => `com${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `lpt${i + 1}`)]);

// ---------- Recursos ----------
function cargarImagen(src) {
  return new Promise((ok, mal) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => mal(new Error(`No cargó ${src}`));
    img.src = src;
  });
}

const recursos = Promise.all([
  cargarImagen('assets/textura-1.png'),
  cargarImagen('assets/textura-2.png'),
  cargarImagen('assets/logo-lt.png'),
]).then(([t1, t2, logo]) => ({ t1, t2, logo }));

// ---------- Almacenamiento en el navegador ----------
const idb = (() => {
  const abrir = () => new Promise((ok, mal) => {
    const r = indexedDB.open('lt-imagenes-web', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
  const op = async (modo, fn) => {
    const db = await abrir();
    return new Promise((ok, mal) => {
      const tx = db.transaction('kv', modo);
      const req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => ok(req && req.result);
      tx.onerror = () => mal(tx.error);
    });
  };
  return {
    get: (k) => op('readonly', (s) => s.get(k)),
    set: (k, v) => op('readwrite', (s) => s.put(v, k)),
    del: (k) => op('readwrite', (s) => s.delete(k)),
  };
})();

// ---------- Estado ----------
function slotVacio() {
  return { foto: null, fotoNombre: '', credito: 'Foto: ', zoom: 1, fx: 0.5, fy: 0.5, blob: null, url: null, kb: 0, sucio: false, slug: '' };
}
const slots = Array.from({ length: NUM_SLOTS }, slotVacio);
let extras = [];
let siguienteExtra = 1;

let temporizadorGuardar = null;
function guardarPronto() {
  clearTimeout(temporizadorGuardar);
  temporizadorGuardar = setTimeout(guardarEstado, 400);
}

async function guardarEstado() {
  try {
    await idb.set('estado', {
      slots: slots.map((s) => ({ credito: s.credito, slug: s.slug, blob: s.blob, kb: s.kb, fotoNombre: s.fotoNombre })),
      extras: extras.map((e) => ({ id: e.id, nombre: e.nombre, blob: e.blob, slug: e.slug })),
    });
  } catch (err) {
    console.warn('No se pudo guardar el estado', err);
  }
}

async function restaurarEstado() {
  let guardado = null;
  try { guardado = await idb.get('estado'); } catch (err) { return; }
  if (!guardado) return;
  (guardado.slots || []).forEach((g, i) => {
    if (i >= NUM_SLOTS) return;
    const s = slots[i];
    s.credito = g.credito ?? s.credito;
    s.slug = g.slug || '';
    s.fotoNombre = g.fotoNombre || '';
    if (g.blob) { s.blob = g.blob; s.url = URL.createObjectURL(g.blob); s.kb = g.kb || g.blob.size / 1024; }
  });
  extras = (guardado.extras || []).map((e) => ({ ...e, url: URL.createObjectURL(e.blob) }));
  siguienteExtra = extras.reduce((m, e) => Math.max(m, e.id), 0) + 1;
}

// ---------- Dibujo ----------
function dibujar(ctx, s, r, escala) {
  ctx.save();
  ctx.setTransform(escala, 0, 0, escala, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  // Foto recortada para cubrir 1800×1105 (como -resize ^ y -crop centrado), con zoom y encuadre.
  const fw = s.foto.width;
  const fh = s.foto.height;
  const base = Math.max(W / fw, H / fh) * s.zoom;
  const dw = fw * base;
  const dh = fh * base;
  const x = -(dw - W) * s.fx;
  const y = -(dh - H) * s.fy;
  ctx.drawImage(s.foto, x, y, dw, dh);

  ctx.drawImage(r.t1, 0, 0, W, H);
  ctx.drawImage(r.t2, 0, 0, W, H);
  ctx.drawImage(r.logo, W - LOGO_MARGEN - r.logo.width, H - LOGO_MARGEN - r.logo.height);

  const texto = (s.credito || '').trim();
  if (texto) {
    ctx.font = CREDITO_FUENTE;
    ctx.textBaseline = 'alphabetic';
    const m = ctx.measureText(texto);
    const asc = m.fontBoundingBoxAscent ?? 24;
    const desc = m.fontBoundingBoxDescent ?? 6;
    const alto = asc + desc;
    const yCaja = H - CREDITO_MARGEN - alto;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(CREDITO_MARGEN, yCaja, m.width, alto);
    ctx.fillStyle = '#fff';
    ctx.fillText(texto, CREDITO_MARGEN, yCaja + asc);
  }
  ctx.restore();
}

function aBlob(canvas, tipo, calidad) {
  return new Promise((ok) => canvas.toBlob(ok, tipo, calidad));
}

// Busca la calidad más alta que deja el archivo en 100 KB o menos.
async function codificarWebp(canvas) {
  const primero = await aBlob(canvas, 'image/webp', Q_MAX / 100);
  if (!primero || primero.type !== 'image/webp') {
    throw new Error('Este navegador no guarda WebP. Use Chrome o Edge.');
  }
  if (primero.size <= MAX_BYTES) return { blob: primero, q: Q_MAX };
  let lo = Q_MIN;
  let hi = Q_MAX - 1;
  let mejor = null;
  while (lo <= hi) {
    const q = Math.floor((lo + hi) / 2);
    const b = await aBlob(canvas, 'image/webp', q / 100);
    if (b.size <= MAX_BYTES) { mejor = { blob: b, q }; lo = q + 1; } else { hi = q - 1; }
  }
  return mejor || { blob: await aBlob(canvas, 'image/webp', Q_MIN / 100), q: Q_MIN };
}

// ---------- Slug ----------
function limpiarSlug(texto) {
  return (texto || '').trim().toLowerCase()
    .normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// ---------- Utilidades ----------
function descargar(blob, nombre) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function extension(nombre) {
  const m = /\.[^.]+$/.exec(nombre || '');
  return m ? m[0].toLowerCase() : '';
}

function sinExtension(nombre) {
  return (nombre || '').replace(/\.[^.]+$/, '');
}

const el1 = document.getElementById('estado-1');
const el2 = document.getElementById('estado-2');

async function leerFoto(file) {
  let bmp = await createImageBitmap(file);
  const lado = Math.max(bmp.width, bmp.height);
  const tope = 3600;
  if (lado > tope) {
    const f = tope / lado;
    const reducida = await createImageBitmap(bmp, {
      resizeWidth: Math.round(bmp.width * f),
      resizeHeight: Math.round(bmp.height * f),
      resizeQuality: 'high',
    });
    bmp.close();
    bmp = reducida;
  }
  return bmp;
}

// ---------- Paso 1: tarjetas ----------
const contSlots = document.getElementById('slots');
const tarjetas = [];

function crearTarjeta(i) {
  const t = document.createElement('div');
  t.className = 'slot';
  t.innerHTML = `
    <div class="slot-cabeza"><span>Imagen ${i + 1} · <span class="nombre">${i + 1}.webp</span></span>
      <span><button type="button" class="mini secundario b-bajar" disabled>Descargar</button>
      <button type="button" class="mini peligro b-quitar">Quitar</button></span></div>
    <div class="lienzo vacio"></div>
    <label class="fila-zoom">Zoom <input type="range" class="r-zoom" min="1" max="2.5" step="0.01" value="1"></label>
    <label>Crédito <input type="text" class="i-credito" maxlength="120"></label>
    <div class="info"></div>
    <input type="file" class="i-foto" accept="image/*" hidden>`;
  const ref = {
    raiz: t,
    lienzo: t.querySelector('.lienzo'),
    zoom: t.querySelector('.r-zoom'),
    credito: t.querySelector('.i-credito'),
    info: t.querySelector('.info'),
    archivo: t.querySelector('.i-foto'),
    bajar: t.querySelector('.b-bajar'),
    quitar: t.querySelector('.b-quitar'),
    canvas: document.createElement('canvas'),
  };
  ref.canvas.width = W / 2;
  ref.canvas.height = Math.round(H / 2);

  const s = () => slots[i];

  ref.lienzo.addEventListener('click', () => { if (!s().foto) ref.archivo.click(); });
  ref.archivo.addEventListener('change', async () => {
    if (ref.archivo.files[0]) await ponerFoto(i, ref.archivo.files[0]);
    ref.archivo.value = '';
  });
  ref.lienzo.addEventListener('dragover', (e) => { e.preventDefault(); ref.lienzo.classList.add('encima'); });
  ref.lienzo.addEventListener('dragleave', () => ref.lienzo.classList.remove('encima'));
  ref.lienzo.addEventListener('drop', async (e) => {
    e.preventDefault();
    ref.lienzo.classList.remove('encima');
    const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/'));
    if (f) await ponerFoto(i, f);
  });

  ref.zoom.addEventListener('input', () => { s().zoom = parseFloat(ref.zoom.value); marcarCambio(i); });
  ref.credito.addEventListener('input', () => { s().credito = ref.credito.value; marcarCambio(i); guardarPronto(); });
  ref.bajar.addEventListener('click', () => { if (s().blob) descargar(s().blob, `${i + 1}.webp`); });
  ref.quitar.addEventListener('click', () => {
    const v = s();
    if (v.foto) v.foto.close();
    if (v.url) URL.revokeObjectURL(v.url);
    slots[i] = slotVacio();
    pintarTarjeta(i);
    pintarFilas();
    guardarEstado();
  });

  // Arrastrar para reencuadrar.
  let arrastre = null;
  ref.canvas.addEventListener('pointerdown', (e) => {
    if (!s().foto) return;
    ref.canvas.setPointerCapture(e.pointerId);
    ref.lienzo.classList.add('arrastrando');
    arrastre = { x: e.clientX, y: e.clientY, fx: s().fx, fy: s().fy };
  });
  ref.canvas.addEventListener('pointermove', (e) => {
    if (!arrastre) return;
    const v = s();
    const rect = ref.canvas.getBoundingClientRect();
    const k = W / rect.width;
    const base = Math.max(W / v.foto.width, H / v.foto.height) * v.zoom;
    const sobraX = v.foto.width * base - W;
    const sobraY = v.foto.height * base - H;
    if (sobraX > 0.5) v.fx = Math.min(1, Math.max(0, arrastre.fx - ((e.clientX - arrastre.x) * k) / sobraX));
    if (sobraY > 0.5) v.fy = Math.min(1, Math.max(0, arrastre.fy - ((e.clientY - arrastre.y) * k) / sobraY));
    marcarCambio(i);
  });
  const soltar = () => { arrastre = null; ref.lienzo.classList.remove('arrastrando'); };
  ref.canvas.addEventListener('pointerup', soltar);
  ref.canvas.addEventListener('pointercancel', soltar);

  contSlots.appendChild(t);
  return ref;
}

const pendientes = new Set();
function redibujar(i) {
  if (pendientes.has(i)) return;
  pendientes.add(i);
  requestAnimationFrame(async () => {
    pendientes.delete(i);
    const s = slots[i];
    if (!s.foto) return;
    const r = await recursos;
    dibujar(tarjetas[i].canvas.getContext('2d'), s, r, tarjetas[i].canvas.width / W);
  });
}

function marcarCambio(i) {
  const s = slots[i];
  if (s.blob) s.sucio = true;
  redibujar(i);
  infoTarjeta(i);
}

function infoTarjeta(i) {
  const s = slots[i];
  const info = tarjetas[i].info;
  info.className = 'info';
  if (s.foto && s.sucio) { info.textContent = 'Hay cambios sin generar.'; info.classList.add('aviso'); }
  else if (s.blob) {
    info.textContent = `Lista: ${s.kb.toFixed(1)} KB${s.q ? `, calidad ${s.q}` : ''}${s.fotoNombre ? ` · ${s.fotoNombre}` : ''}`;
    info.classList.add('ok');
  } else if (s.foto) info.textContent = `Sin generar · ${s.fotoNombre}`;
  else info.textContent = '';
}

function pintarTarjeta(i) {
  const s = slots[i];
  const ref = tarjetas[i];
  ref.lienzo.innerHTML = '';
  ref.lienzo.classList.toggle('vacio', !s.foto && !s.blob);
  if (s.foto) {
    ref.lienzo.appendChild(ref.canvas);
    redibujar(i);
  } else if (s.blob) {
    const img = document.createElement('img');
    img.src = s.url;
    img.alt = '';
    img.title = 'Generada en una sesión anterior. Cargue la foto otra vez si quiere cambiarla.';
    ref.lienzo.appendChild(img);
    ref.lienzo.style.cursor = 'default';
  } else {
    ref.lienzo.textContent = 'Haga clic o suelte aquí una foto';
    ref.lienzo.style.cursor = '';
  }
  if (s.foto) ref.lienzo.style.cursor = '';
  ref.zoom.value = s.zoom;
  ref.zoom.disabled = !s.foto;
  ref.credito.value = s.credito;
  ref.bajar.disabled = !s.blob;
  infoTarjeta(i);
}

async function ponerFoto(i, file) {
  try {
    const bmp = await leerFoto(file);
    const s = slots[i];
    if (s.foto) s.foto.close();
    s.foto = bmp;
    s.fotoNombre = file.name;
    s.zoom = 1; s.fx = 0.5; s.fy = 0.5;
    s.sucio = !!s.blob;
    pintarTarjeta(i);
  } catch (err) {
    el1.textContent = `No pude abrir ${file.name}: ${err.message}`;
  }
}

document.getElementById('input-fotos').addEventListener('change', async (e) => {
  const archivos = [...e.target.files].filter((f) => f.type.startsWith('image/'));
  e.target.value = '';
  const libres = slots.map((s, i) => (!s.foto && !s.blob ? i : -1)).filter((i) => i >= 0);
  const destino = libres.length >= archivos.length ? libres : [...libres, ...slots.map((_, i) => i).filter((i) => !libres.includes(i))];
  const usar = archivos.slice(0, NUM_SLOTS);
  for (let k = 0; k < usar.length; k++) await ponerFoto(destino[k], usar[k]);
  el1.textContent = archivos.length > NUM_SLOTS ? `Se cargaron las primeras ${NUM_SLOTS} fotos. El máximo es ${NUM_SLOTS}.` : '';
});

document.getElementById('btn-generar').addEventListener('click', async () => {
  const r = await recursos;
  const lista = slots.map((s, i) => i).filter((i) => slots[i].foto && (slots[i].sucio || !slots[i].blob));
  if (!lista.length) {
    el1.textContent = slots.some((s) => s.foto) ? 'Todas las imágenes ya están generadas.' : 'Cargue al menos una foto.';
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const lineas = [];
  try {
    for (const i of lista) {
      el1.textContent = `Generando ${i + 1}.webp…`;
      const s = slots[i];
      if (!s.credito.trim() || s.credito.trim() === 'Foto:') lineas.push(`${i + 1}.webp no tiene crédito.`);
      dibujar(ctx, s, r, 1);
      const { blob, q } = await codificarWebp(canvas);
      if (s.url) URL.revokeObjectURL(s.url);
      s.blob = blob;
      s.url = URL.createObjectURL(blob);
      s.kb = blob.size / 1024;
      s.q = q;
      s.sucio = false;
      infoTarjeta(i);
      tarjetas[i].bajar.disabled = false;
      if (blob.size > MAX_BYTES) lineas.push(`${i + 1}.webp quedó en ${s.kb.toFixed(1)} KB aun con calidad ${Q_MIN}.`);
    }
  } catch (err) {
    el1.textContent = err.message;
    return;
  }
  await guardarEstado();
  pintarFilas();
  actualizarZipNumeros();
  el1.textContent = [`Listas: ${lista.map((i) => `${i + 1}.webp`).join(', ')}.`, ...lineas].join('\n');
});

function actualizarZipNumeros() {
  document.getElementById('btn-zip-numeros').disabled = !slots.some((s) => s.blob);
}

document.getElementById('btn-zip-numeros').addEventListener('click', async () => {
  const archivos = slots.map((s, i) => ({ nombre: `${i + 1}.webp`, blob: s.blob })).filter((a) => a.blob);
  descargar(await crearZip(archivos), 'imagenes-lt.zip');
});

document.getElementById('btn-limpiar').addEventListener('click', async () => {
  if (!confirm('Esto borra las fotos, las imágenes generadas y los slugs guardados en este navegador. ¿Seguir?')) return;
  slots.forEach((s, i) => {
    if (s.foto) s.foto.close();
    if (s.url) URL.revokeObjectURL(s.url);
    slots[i] = slotVacio();
    pintarTarjeta(i);
  });
  extras.forEach((e) => URL.revokeObjectURL(e.url));
  extras = [];
  await idb.del('estado');
  pintarFilas();
  actualizarZipNumeros();
  el1.textContent = '';
  el2.textContent = '';
});

// ---------- Paso 2: filas ----------
const cuerpo = document.getElementById('filas');

function filas() {
  const deSlots = slots
    .map((s, i) => ({ clave: `s${i}`, nombre: `${i + 1}.webp`, obj: s }))
    .filter((f) => f.obj.blob);
  const deExtras = extras.map((e) => ({ clave: `e${e.id}`, nombre: e.nombre, obj: e }));
  return [...deSlots, ...deExtras].map((f) => ({ ...f, blob: f.obj.blob, url: f.obj.url }));
}

function evaluar(lista) {
  const cuenta = {};
  lista.forEach((f) => {
    const slug = limpiarSlug(f.obj.slug);
    f.slug = slug;
    f.final = slug ? `${slug}${extension(f.nombre)}` : '';
    f.error = '';
    if (f.obj.slug && !slug) f.error = 'El slug no tiene letras ni números.';
    else if (RESERVADOS.has(slug)) f.error = `"${slug}" es un nombre reservado por Windows.`;
    if (f.final) cuenta[f.final] = (cuenta[f.final] || 0) + 1;
  });
  lista.forEach((f) => { if (f.final && cuenta[f.final] > 1) f.error = 'Hay otro archivo con este mismo nombre.'; });
  return lista;
}

function pintarFilas() {
  const lista = evaluar(filas());
  cuerpo.innerHTML = '';
  if (!lista.length) {
    cuerpo.innerHTML = '<tr class="vacia"><td colspan="5">Aquí aparecen las imágenes generadas en el paso 1 y las que agregue.</td></tr>';
    return;
  }
  lista.forEach((f) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="mini-img"><img alt=""></td>
      <td class="nom"></td>
      <td><input type="text" class="i-slug" placeholder="slug-de-la-nota"></td>
      <td class="final"></td>
      <td></td>`;
    tr.querySelector('img').src = f.url;
    tr.querySelector('.nom').textContent = f.nombre;
    const input = tr.querySelector('.i-slug');
    input.value = f.obj.slug || '';
    const celdaFinal = tr.querySelector('.final');
    const pintarFinal = () => {
      const [g] = evaluar([{ ...f }]);
      celdaFinal.textContent = g.error || g.final || '—';
      celdaFinal.classList.toggle('error', !!g.error);
    };
    input.addEventListener('input', () => { f.obj.slug = input.value; pintarFinal(); guardarPronto(); });
    input.addEventListener('change', pintarFilas);
    celdaFinal.textContent = f.error || f.final || '—';
    celdaFinal.classList.toggle('error', !!f.error);
    if (f.clave.startsWith('e')) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mini peligro';
      b.textContent = 'Quitar';
      b.addEventListener('click', () => {
        extras = extras.filter((e) => e !== f.obj);
        URL.revokeObjectURL(f.url);
        pintarFilas();
        guardarEstado();
      });
      tr.lastElementChild.appendChild(b);
    }
    cuerpo.appendChild(tr);
  });
}

document.getElementById('input-extras').addEventListener('change', async (e) => {
  for (const f of e.target.files) {
    if (!f.type.startsWith('image/')) continue;
    extras.push({ id: siguienteExtra++, nombre: f.name, blob: f, url: URL.createObjectURL(f), slug: '' });
  }
  e.target.value = '';
  pintarFilas();
  guardarEstado();
});

document.getElementById('btn-pegar').addEventListener('click', () => {
  const texto = document.getElementById('input-pegar').value;
  const lista = filas();
  const lineas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let enOrden = 0;
  const sinPareja = [];
  for (const linea of lineas) {
    const partes = linea.split(/\t|;/).map((p) => p.trim());
    if (partes.length >= 2 && partes[1]) {
      const [nombre, slug] = partes;
      if (nombre.toLowerCase() === 'nombre' && slug.toLowerCase() === 'slug') continue;
      const fila = lista.find((f) => sinExtension(f.nombre).toLowerCase() === sinExtension(nombre).toLowerCase());
      if (fila) fila.obj.slug = slug; else sinPareja.push(nombre);
    } else if (enOrden < lista.length) {
      lista[enOrden++].obj.slug = partes[0];
    }
  }
  pintarFilas();
  guardarEstado();
  el2.textContent = sinPareja.length ? `No encontré estas imágenes: ${sinPareja.join(', ')}.` : 'Slugs aplicados.';
});

function listasParaGuardar() {
  const lista = evaluar(filas());
  const errores = lista.filter((f) => f.error).map((f) => `${f.nombre}: ${f.error}`);
  const sinSlug = lista.filter((f) => !f.final && !f.error).map((f) => f.nombre);
  const listas = lista.filter((f) => f.final && !f.error);
  return { lista, listas, errores, sinSlug };
}

function resumen({ errores, sinSlug }, hechas) {
  const out = [...hechas];
  if (sinSlug.length) out.push(`Sin slug, se omitieron: ${sinSlug.join(', ')}.`);
  if (errores.length) out.push(`Con error, se omitieron:\n  ${errores.join('\n  ')}`);
  return out.join('\n');
}

document.getElementById('btn-zip-slugs').addEventListener('click', async () => {
  const r = listasParaGuardar();
  if (!r.listas.length) { el2.textContent = resumen(r, ['No hay imágenes con slug.']); return; }
  descargar(await crearZip(r.listas.map((f) => ({ nombre: f.final, blob: f.blob }))), 'imagenes-lt-slugs.zip');
  el2.textContent = resumen(r, [`ZIP con ${r.listas.length} imagen${r.listas.length === 1 ? '' : 'es'}.`]);
});

// Guardar directo en una carpeta (Chrome y Edge). La carpeta queda recordada.
const elCarpeta = document.getElementById('carpeta-actual');

async function pedirCarpeta() {
  const h = await window.showDirectoryPicker({ id: 'lt-imagenes-subir', mode: 'readwrite' });
  await idb.set('carpeta', h);
  elCarpeta.textContent = `Carpeta de destino: ${h.name}`;
  return h;
}

async function carpetaConPermiso() {
  let h = null;
  try { h = await idb.get('carpeta'); } catch (err) { h = null; }
  if (!h) return pedirCarpeta();
  const modo = { mode: 'readwrite' };
  if ((await h.queryPermission(modo)) === 'granted') return h;
  if ((await h.requestPermission(modo)) === 'granted') return h;
  return pedirCarpeta();
}

async function existe(carpeta, nombre) {
  try { await carpeta.getFileHandle(nombre); return true; } catch (err) { return false; }
}

document.getElementById('btn-guardar-carpeta').addEventListener('click', async () => {
  if (!window.showDirectoryPicker) {
    el2.textContent = 'Este navegador no puede guardar en carpetas. Use Chrome o Edge, o descargue el ZIP.';
    return;
  }
  const r = listasParaGuardar();
  if (!r.listas.length) { el2.textContent = resumen(r, ['No hay imágenes con slug.']); return; }
  let carpeta;
  try { carpeta = await carpetaConPermiso(); } catch (err) { if (err.name !== 'AbortError') el2.textContent = err.message; return; }
  const hechas = [];
  let reemplazadas = 0;
  for (const f of r.listas) {
    try {
      const habia = await existe(carpeta, f.final);
      const fh = await carpeta.getFileHandle(f.final, { create: true });
      const w = await fh.createWritable();
      await w.write(f.blob);
      await w.close();
      if (habia) reemplazadas++;
      hechas.push(`${habia ? 'Reemplazada' : 'Copiada'}: ${f.nombre} → ${f.final}`);
    } catch (err) {
      r.errores.push(`${f.nombre}: ${err.message}`);
    }
  }
  hechas.push(`En ${carpeta.name}: ${hechas.length} imagen${hechas.length === 1 ? '' : 'es'}, ${reemplazadas} reemplazada${reemplazadas === 1 ? '' : 's'}. Drive las sube cuando sincronice.`);
  el2.textContent = resumen(r, hechas);
});

document.getElementById('btn-cambiar-carpeta').addEventListener('click', async () => {
  if (!window.showDirectoryPicker) { el2.textContent = 'Este navegador no puede guardar en carpetas. Use Chrome o Edge.'; return; }
  try { await pedirCarpeta(); } catch (err) { if (err.name !== 'AbortError') el2.textContent = err.message; }
});

// ---------- Inicio ----------
(async () => {
  for (let i = 0; i < NUM_SLOTS; i++) tarjetas.push(crearTarjeta(i));
  await restaurarEstado();
  slots.forEach((_, i) => pintarTarjeta(i));
  pintarFilas();
  actualizarZipNumeros();
  try {
    const h = await idb.get('carpeta');
    elCarpeta.textContent = h ? `Carpeta de destino: ${h.name}` : 'La primera vez que guarde, escoja la carpeta Imagenes-subirLT de Drive. El navegador la recuerda.';
  } catch (err) { /* sin IndexedDB */ }
})();
