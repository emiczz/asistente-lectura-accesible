// Uso:
//   node pruebas/integracion-lote.js "C:\ruta\a\la\carpeta" [urlDelServidor] [etiqueta]
//
// Ejemplos:
//   node pruebas/integracion-lote.js "C:\Users\Emiliano\Desktop\LOTE" https://asistente-backend-qfhg.onrender.com render
//   node pruebas/integracion-lote.js "C:\Users\Emiliano\Desktop\LOTE" http://localhost:3000 local
//
// Manda cada foto de la carpeta al servidor (el mismo pedido que hace la app: POST a /ocr-upload
// con el archivo en el campo "file"), compara el texto que vuelve con el texto esperado y guarda
// los resultados en la carpeta "resultados-lote". Necesita Node 18 o superior; no instala nada.

const fs = require("node:fs");
const path = require("node:path");

const CARPETA = process.argv[2];
const SERVIDOR = (process.argv[3] || "http://localhost:3000").replace(/\/+$/, "");
const ETIQUETA = process.argv[4] || "lote";

// Criterio de aprobación (se fija antes de medir)
const UMBRAL_ACIERTO = 0.9; // al menos 90% de las palabras del texto esperado tienen que aparecer
const UMBRAL_RUIDO = 0.1;   // como máximo 10% de las palabras devueltas pueden sobrar

const ESPERA_MAXIMA_MS = 90000;   // un servidor dormido puede tardar en contestar
const PAUSA_ENTRE_FOTOS_MS = 1000;

// ---------- Comparación de textos ----------

// Pasa el texto a una lista de palabras: sin mayúsculas, sin acentos y sin signos
function palabras(texto) {
  return texto
    .toLowerCase()
    .normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function contar(lista) {
  const cuenta = new Map();
  for (const p of lista) cuenta.set(p, (cuenta.get(p) || 0) + 1);
  return cuenta;
}

// Acierto: de las palabras del texto esperado, cuántas aparecen en lo que devolvió el servidor.
// Ruido: de las palabras que devolvió el servidor, cuántas sobran (no estaban en el texto esperado).
// Se cuentan las repeticiones: si una palabra aparece 3 veces en el texto esperado, vale 3.
function comparar(esperado, obtenido) {
  const esp = palabras(esperado);
  const obt = palabras(obtenido);
  const cuentaEsp = contar(esp);
  const cuentaObt = contar(obt);
  let coinciden = 0;
  for (const [p, n] of cuentaEsp) coinciden += Math.min(n, cuentaObt.get(p) || 0);
  return {
    acierto: esp.length ? coinciden / esp.length : 0,
    ruido: obt.length ? (obt.length - coinciden) / obt.length : 0,
    palabrasDevueltas: obt.length,
    palabrasEsperadas: esp.length,
  };
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const porcentaje = (x) => Math.round(x * 100);

// ---------- Textos esperados ----------

// La foto "plan-lejos.jpg" usa el texto de "plan-base.txt": todas las fotos de un mismo documento
// comparten el texto esperado.
function leerEsperado(documento) {
  const ruta = path.join(CARPETA, `${documento}-base.txt`);
  if (!fs.existsSync(ruta)) return null;
  return fs.readFileSync(ruta, "utf8").replace(/^\uFEFF/, "");
}

// ---------- Una foto ----------

async function probarFoto(foto) {
  const nombre = path.parse(foto).name;               // "plan-poca-luz"
  const corte = nombre.indexOf("-");
  const documento = corte > 0 ? nombre.slice(0, corte) : nombre;  // "plan"
  const condicion = corte > 0 ? nombre.slice(corte + 1) : "";     // "poca-luz"
  const esperaRechazo = condicion.includes("cortado");
  const bytes = fs.readFileSync(path.join(CARPETA, foto));

  const fila = {
    foto, documento, condicion,
    peso_original_KB: Math.round(bytes.length / 1024),
    respuesta: "", http: "", acierto_pct: "", ruido_pct: "", lineas_descartadas: "",
    palabras_devueltas: "", ms: "", peso_enviado: "", estado: "", detalle: "",
  };

  const esperado = leerEsperado(documento);
  if (esperado === null) {
    fila.estado = "SIN TEXTO ESPERADO";
    fila.detalle = `Falta ${documento}-base.txt en la carpeta`;
    return { fila, texto: "" };
  }

  const tipo = /\.png$/i.test(foto) ? "image/png" : /\.webp$/i.test(foto) ? "image/webp" : "image/jpeg";
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: tipo }), foto);

  const inicio = Date.now();
  let resp, crudo, cuerpo = null;
  try {
    resp = await fetch(`${SERVIDOR}/ocr-upload`, { method: "POST", body: form, signal: AbortSignal.timeout(ESPERA_MAXIMA_MS) });
    crudo = await resp.text();
    try { cuerpo = JSON.parse(crudo); } catch { cuerpo = null; }
  } catch (error) {
    fila.ms = Date.now() - inicio;
    fila.respuesta = "sin respuesta";
    fila.estado = "FALLIDA";
    fila.detalle = `No hubo respuesta: ${error.message}`;
    return { fila, texto: "" };
  }
  fila.ms = Date.now() - inicio;
  fila.http = resp.status;

    let texto = "";
  let cumple = false;

  if (resp.ok && cuerpo && typeof cuerpo.text === "string") {
    texto = cuerpo.text;
    fila.respuesta = "texto";
    const r = comparar(esperado, texto);
    fila.acierto_pct = porcentaje(r.acierto);
    fila.ruido_pct = porcentaje(r.ruido);
    fila.palabras_devueltas = r.palabrasDevueltas;
    fila.lineas_descartadas = cuerpo.segmentation?.discardedLines ?? "";
    fila.peso_enviado = cuerpo.imageSize || "";
    cumple = r.acierto >= UMBRAL_ACIERTO && r.ruido <= UMBRAL_RUIDO;
    fila.detalle = cumple ? "" : `Acierto ${fila.acierto_pct}% y ruido ${fila.ruido_pct}%`;
  } else if (resp.status >= 400 && resp.status < 500 && cuerpo && cuerpo.error) {
    // El servidor rechazó la foto a propósito (por ejemplo, texto fragmentado o sin texto)
    fila.respuesta = "rechazo";
    fila.detalle = cuerpo.suggestion ? `${cuerpo.error}. ${cuerpo.suggestion}` : cuerpo.error;
  } else {
    // Falló el servidor (error 500 u otra respuesta inesperada): no es un rechazo a propósito.
    // Se guarda el motivo que informa el servidor en el campo "details".
    fila.respuesta = "error del servidor";
    if (cuerpo && (cuerpo.error || cuerpo.details)) {
      fila.detalle = [cuerpo.error, cuerpo.details].filter(Boolean).join(": ");
    } else {
      fila.detalle = `Respuesta que no es un JSON: ${(crudo || "").replace(/\s+/g, " ").slice(0, 80)}`;
    }
  }

  // Foto "cortada": lo que no puede pasar es leer un texto incompleto sin avisar.
  // Está bien que el servidor la rechace a propósito, o que el texto igual salga completo.
  if (esperaRechazo) {
    if (fila.respuesta === "rechazo") { fila.estado = "APROBADA"; fila.detalle = `Avisó que no pudo leer: ${fila.detalle}`; }
    else if (cumple) { fila.estado = "APROBADA"; fila.detalle = "El texto salió completo"; }
    else if (fila.respuesta === "texto") { fila.estado = "FALLIDA"; fila.detalle = `Leyó un texto incompleto sin avisar (${fila.detalle})`; }
    else { fila.estado = "FALLIDA"; fila.detalle = `Falló el servidor: ${fila.detalle}`; }
  } else {
    fila.estado = cumple ? "APROBADA" : "FALLIDA";
    if (fila.respuesta === "rechazo") fila.detalle = `El servidor rechazó una foto que debía leer: ${fila.detalle}`;
    else if (fila.respuesta === "error del servidor") fila.detalle = `Falló el servidor: ${fila.detalle}`;
  }
  return { fila, texto };
}
// ---------- Programa principal ----------

async function main() {
  if (!CARPETA || !fs.existsSync(CARPETA)) {
    console.log('Uso: node pruebas/integracion-lote.js "C:\\ruta\\a\\la\\carpeta" [urlDelServidor] [etiqueta]');
    return;
  }
  const fotos = fs.readdirSync(CARPETA).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
  if (fotos.length === 0) return console.log("No hay fotos (jpg, png o webp) en la carpeta.");

  console.log(`Servidor: ${SERVIDOR}   Fotos: ${fotos.length}   Etiqueta: ${ETIQUETA}`);

  // Se despierta el servidor para no medir ese arranque en la primera foto
  const inicio = Date.now();
  try {
    const r = await fetch(`${SERVIDOR}/`, { signal: AbortSignal.timeout(ESPERA_MAXIMA_MS) });
    console.log(`El servidor contestó (${r.status}) en ${Date.now() - inicio} ms\n`);
  } catch (error) {
    console.log(`Aviso: el servidor no contestó a la consulta inicial (${error.message}). Se intenta igual con las fotos.\n`);
  }

  const salida = path.join("resultados-lote", ETIQUETA);
  fs.mkdirSync(path.join(salida, "textos"), { recursive: true });

  const filas = [];
  for (const foto of fotos) {
    const { fila, texto } = await probarFoto(foto);
    filas.push(fila);
    if (texto) fs.writeFileSync(path.join(salida, "textos", path.parse(foto).name + ".txt"), texto, "utf8");
    console.log(`${fila.estado.padEnd(9)} ${foto.padEnd(24)} ${String(fila.respuesta).padEnd(9)} acierto ${String(fila.acierto_pct).padStart(3)}%  ruido ${String(fila.ruido_pct).padStart(3)}%  ${fila.ms} ms`);
    await pausa(PAUSA_ENTRE_FOTOS_MS);
  }

  const columnas = ["foto","documento","condicion","peso_original_KB","respuesta","http","acierto_pct","ruido_pct","lineas_descartadas","palabras_devueltas","peso_enviado","ms","estado","detalle"];
  const celda = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [columnas.join(";"), ...filas.map((f) => columnas.map((c) => celda(f[c])).join(";"))].join("\n");
  const archivoCsv = path.join(salida, `resultados-${ETIQUETA}.csv`);
  fs.writeFileSync(archivoCsv, "\ufeff" + csv, "utf8");

  const aprobadas = filas.filter((f) => f.estado === "APROBADA").length;
  console.log(`\n${aprobadas} de ${filas.length} fotos aprobadas (acierto de ${porcentaje(UMBRAL_ACIERTO)}% o más y ruido de ${porcentaje(UMBRAL_RUIDO)}% o menos).`);
  console.log(`Resultados en ${archivoCsv} y textos devueltos en ${path.join(salida, "textos")}`);
}

main();