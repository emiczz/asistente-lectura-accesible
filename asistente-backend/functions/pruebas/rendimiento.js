/**
 * REN: pruebas de rendimiento. Servidor real, fotos reales, nada simulado.
 *
 * Uso (desde la carpeta functions):
 *   node pruebas/rendimiento.js serie      <URL> [etiqueta]   REN-01 y REN-02: 10 fotos seguidas (10 llamadas a OCR.space)
 *   node pruebas/rendimiento.js frio       <URL> [etiqueta]   REN-03: arranque en frío (1 llamada; el servidor debe estar dormido)
 *   node pruebas/rendimiento.js compresion                    REN-04: sharp con las 16 fotos, 2 rondas (sin red, sin cuota)
 *   REN-05 es manual, en el celular: se completa planilla-silencio-celular.csv
 *
 * Variables de entorno:
 *   FOTOS_RENDIMIENTO (o FOTOS_COMPRESION) = carpeta con el lote de fotos
 *   PAUSA_S = segundos entre fotos de la serie (por defecto 5, como quien escucha y pasa de hoja)
 *
 * REN-02 necesita que el servidor mande el encabezado Server-Timing (parche de index.js).
 */
const fs = require("fs");
const path = require("path");

const MODO = process.argv[2];
const URL_BASE = (process.argv[3] || "").replace(/\/+$/, "");
const ETIQUETA = process.argv[4] || (MODO === "compresion" ? "local" : /localhost|127\.0\.0\.1/.test(URL_BASE) ? "local" : "render");
const FOTOS = process.env.FOTOS_RENDIMIENTO || process.env.FOTOS_COMPRESION || "";
const PAUSA_S = Number(process.env.PAUSA_S || 5);
const TIMEOUT_MS = 90000;

// Criterios (definidos antes de correr)
const LIMITE_APP_S = 30;        // timeout de axios en uploadImageForOCR (sale del código de la app)
const LIMITE_RAM_MB = 512;      // PROPUESTA: límite del plan gratis de Render; confirmalo en tu panel
const UMBRAL_DESPIERTO_S = 8;   // PROPUESTA: si GET / responde en menos, el servidor no estaba dormido
const LIMITE_COMPRESION_S = 5;  // PROPUESTA: por foto, en tu PC (en Render gratis será más lento)

const SERIE = ["fayol-base.jpg", "liderazgo-base.jpg", "plan-base.jpg", "fayol-torcida.jpg", "liderazgo-torcida.jpg",
  "plan-poca-luz.jpg", "liderazgo-poca-luz.jpg", "fayol-reflejo.jpg", "plan-reflejo.jpg", "plan-lejos.jpg"];

const ok = (detalle) => ({ estado: "APROBADA", detalle });
const fallo = (detalle) => ({ estado: "FALLIDA", detalle });
const noEval = (detalle) => ({ estado: "NO EVALUABLE", detalle });
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const seg = (ms) => (ms / 1000).toFixed(1);

function estadisticas(v0) {
  const v = [...v0].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return { min: v[0], mediana: v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2, max: v[v.length - 1] };
}
const rango = (e) => `mín ${seg(e.min)} s, mediana ${seg(e.mediana)} s, máx ${seg(e.max)} s`;

// Server-Timing: "compresion;dur=812, ocr;dur=4311, total;dur=5200, ram;desc=\"231 MB\""
function leerEtapas(cabecera) {
  if (!cabecera) return null;
  const e = {};
  for (const m of cabecera.matchAll(/([a-z]+);(?:dur=([\d.]+)|desc="?([^",]+)"?)/g)) {
    if (m[2] !== undefined) e[m[1]] = Number(m[2]);
    else if (m[1] === "ram") e.ram = parseInt(m[3], 10);
  }
  return Object.keys(e).length ? e : null;
}

async function pedirRaiz() {
  const t0 = performance.now();
  try {
    const r = await fetch(URL_BASE + "/", { signal: AbortSignal.timeout(TIMEOUT_MS) });
    await r.text();
    return { status: r.status, ms: performance.now() - t0 };
  } catch (e) {
    return { status: null, ms: performance.now() - t0, error: e.name === "TimeoutError" ? `sin respuesta en ${TIMEOUT_MS / 1000} s` : e.message };
  }
}

async function enviarFoto(nombre) {
  const f = new FormData();
  f.append("file", new Blob([fs.readFileSync(path.join(FOTOS, nombre))], { type: "image/jpeg" }), nombre);
  const t0 = performance.now();
  try {
    const r = await fetch(URL_BASE + "/ocr-upload", { method: "POST", body: f, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const texto = await r.text();
    return { status: r.status, ms: performance.now() - t0, texto, etapas: leerEtapas(r.headers.get("server-timing")) };
  } catch (e) {
    return { status: null, ms: performance.now() - t0, error: e.name === "TimeoutError" ? `sin respuesta en ${TIMEOUT_MS / 1000} s` : e.message };
  }
}

const ocrCaido = (r) => r.status === 429 || (r.status >= 500 && /status code 429|ECONNRESET|ENOTFOUND|ETIMEDOUT|timeout of/i.test(r.texto || ""));
const procesada = (r) => r.status === 200 || r.status === 400; // el servidor hizo su trabajo (aceptó o rechazó por el contenido)

function problema(r, nombre) {
  if (ocrCaido(r)) return noEval(`OCR.space no atendió el pedido (${nombre}): ${r.status}`);
  if (r.error) return fallo(`${nombre}: ${r.error} (${seg(r.ms)} s)`);
  if (!procesada(r)) return fallo(`${nombre}: respondió ${r.status}: ${(r.texto || "").replace(/\s+/g, " ").slice(0, 120)}`);
  return null;
}

function faltantes(nombres) {
  if (!FOTOS || !fs.existsSync(FOTOS)) return "falta la carpeta de fotos (FOTOS_RENDIMIENTO)";
  const f = nombres.filter((n) => !fs.existsSync(path.join(FOTOS, n)));
  return f.length ? `faltan en la carpeta de fotos: ${f.join(", ")}` : null;
}

// ---------- REN-01: sesión de 10 fotos seguidas (tiempo total por foto) ----------
let ultimaSerie = null;
async function ren01(crudo) {
  const falta = faltantes(SERIE);
  if (falta) return noEval(falta);
  const filas = [];
  for (let i = 0; i < SERIE.length; i++) {
    const r = await enviarFoto(SERIE[i]);
    const et = r.etapas;
    crudo.push(`#${i + 1} ${SERIE[i]}: status ${r.status ?? "sin respuesta"}, total ${seg(r.ms)} s` +
      (et ? `, compresión ${seg(et.compresion ?? 0)} s, OCR.space ${seg(et.ocr ?? 0)} s, RAM ${et.ram ?? "?"} MB` : ""));
    const p = problema(r, SERIE[i]);
    if (p) return p.estado === "NO EVALUABLE" ? p : fallo(`${p.detalle} (en la foto ${i + 1} de ${SERIE.length})`);
    filas.push(r);
    if (i < SERIE.length - 1) await pausa(PAUSA_S * 1000);
  }
  ultimaSerie = filas;
  const t = filas.map((r) => r.ms);
  const e = estadisticas(t);
  const prim = estadisticas(t.slice(0, 3)).mediana, ult = estadisticas(t.slice(-3)).mediana;
  const detalle = `${SERIE.length} fotos seguidas: ${rango(e)}. Mediana de las primeras 3: ${seg(prim)} s, de las últimas 3: ${seg(ult)} s`;
  return e.max < LIMITE_APP_S * 1000 ? ok(detalle) : fallo(`${detalle}. Alguna foto superó los ${LIMITE_APP_S} s que espera la app`);
}

// ---------- REN-02: tiempo por etapa y RAM por foto (sale de la misma serie) ----------
async function ren02() {
  if (!ultimaSerie) return noEval("la serie de REN-01 no terminó");
  const con = ultimaSerie.filter((r) => r.etapas);
  if (!con.length) return noEval("el servidor no manda Server-Timing: aplicá el parche de index.js y repetí");
  const comp = estadisticas(con.map((r) => r.etapas.compresion ?? 0));
  const ocr = estadisticas(con.map((r) => r.etapas.ocr ?? 0));
  const rams = con.map((r) => r.etapas.ram).filter(Number.isFinite);
  let detalle = `Compresión: ${rango(comp)}. OCR.space: ${rango(ocr)} (el servidor le da hasta 30 s)`;
  if (!rams.length) return noEval(`${detalle}. El servidor no informó la RAM`);
  const ramMax = Math.max(...rams);
  detalle += `. RAM: primera ${rams[0]} MB, última ${rams[rams.length - 1]} MB, máxima ${ramMax} MB`;
  return ramMax < LIMITE_RAM_MB ? ok(detalle) : fallo(`${detalle}. Superó los ${LIMITE_RAM_MB} MB`);
}

// ---------- REN-03: arranque en frío de Render ----------
async function ren03(crudo) {
  const falta = faltantes(["fayol-base.jpg"]);
  if (falta) return noEval(falta);
  console.log("El servidor tiene que haber estado sin uso al menos 15 minutos. Midiendo...");
  const g = await pedirRaiz();
  crudo.push(`primer GET /: status ${g.status ?? "sin respuesta"} en ${seg(g.ms)} s`);
  if (g.error) return fallo(`El primer pedido falló: ${g.error}`);
  const f = await enviarFoto("fayol-base.jpg");
  crudo.push(`foto justo después: status ${f.status ?? "sin respuesta"} en ${seg(f.ms)} s`);
  const detalle = `Primer pedido (despertar): ${seg(g.ms)} s. Foto enviada enseguida: ${seg(f.ms)} s`;
  if (g.ms < UMBRAL_DESPIERTO_S * 1000) return noEval(`${detalle}. El servidor parece haber estado despierto; dejalo sin uso 15 minutos o más y repetí`);
  const p = problema(f, "fayol-base.jpg");
  if (p) return p.estado === "FALLIDA" ? fallo(`${detalle}. ${p.detalle}`) : p;
  return f.ms < LIMITE_APP_S * 1000 ? ok(detalle) : fallo(`${detalle}. La foto superó los ${LIMITE_APP_S} s que espera la app`);
}

// ---------- REN-04: compresión (sharp): tiempo y memoria con todas las fotos, 2 rondas, sin red ----------
async function ren04(crudo) {
  if (!FOTOS || !fs.existsSync(FOTOS)) return noEval("falta la carpeta de fotos (FOTOS_RENDIMIENTO)");
  const { comprimirImagen } = require(path.join(__dirname, "..", "index.js"));
  const fotos = fs.readdirSync(FOTOS).filter((f) => /\.jpe?g$/i.test(f)).sort();
  if (!fotos.length) return noEval("no hay fotos .jpg en la carpeta");
  const log = console.log, warn = console.warn;
  const tiempos = [];
  let ramMax = 0, ramRonda1 = 0, ramRonda2 = 0;
  for (const ronda of [1, 2]) {
    for (const nombre of fotos) {
      const buf = fs.readFileSync(path.join(FOTOS, nombre));
      console.log = () => {}; console.warn = () => {};
      const t0 = performance.now();
      let salida;
      try { salida = await comprimirImagen(buf); } finally { console.log = log; console.warn = warn; }
      const ms = performance.now() - t0;
      const ram = process.memoryUsage().rss / 1048576;
      ramMax = Math.max(ramMax, ram);
      tiempos.push(ms);
      crudo.push(`ronda ${ronda} ${nombre}: ${seg(ms)} s, ${(buf.length / 1024).toFixed(0)} KB -> ${(salida.buffer.length / 1024).toFixed(0)} KB, intentos ${salida.intentos}, RAM ${ram.toFixed(0)} MB`);
    }
    if (ronda === 1) ramRonda1 = process.memoryUsage().rss / 1048576; else ramRonda2 = process.memoryUsage().rss / 1048576;
  }
  const e = estadisticas(tiempos);
  const detalle = `${fotos.length} fotos x 2 rondas: ${rango(e)}. RAM máxima ${ramMax.toFixed(0)} MB (fin ronda 1: ${ramRonda1.toFixed(0)} MB, fin ronda 2: ${ramRonda2.toFixed(0)} MB)`;
  if (e.max > LIMITE_COMPRESION_S * 1000) return fallo(`${detalle}. Alguna foto tardó más de ${LIMITE_COMPRESION_S} s en comprimirse`);
  if (ramMax > LIMITE_RAM_MB) return fallo(`${detalle}. Superó los ${LIMITE_RAM_MB} MB`);
  return ok(detalle);
}

// ---------- ejecución ----------
const CASOS = {
  serie: [["REN-01", "Sesión de 10 fotos seguidas", ren01], ["REN-02", "Tiempo por etapa y RAM por foto", ren02]],
  frio: [["REN-03", "Arranque en frío de Render", ren03]],
  compresion: [["REN-04", "Compresión con sharp: tiempo y memoria", ren04]],
};

(async () => {
  if (!CASOS[MODO] || (MODO !== "compresion" && !URL_BASE)) {
    console.error("Uso:\n  node pruebas/rendimiento.js serie <URL> [etiqueta]\n  node pruebas/rendimiento.js frio <URL> [etiqueta]\n  node pruebas/rendimiento.js compresion");
    process.exit(2);
  }
  if (MODO === "serie") {
    const c = await pedirRaiz(); // calentamiento: no se cuenta
    console.log(`Calentamiento: ${c.error ? "falló: " + c.error : "respondió " + c.status} en ${seg(c.ms)} s (no se cuenta)`);
    if (c.error) { console.error("No hay servidor respondiendo en esa dirección."); process.exit(2); }
  }
  const salida = path.join("resultados-rendimiento", ETIQUETA);
  fs.mkdirSync(salida, { recursive: true });
  const filas = [["id", "prueba", "estado", "detalle"]];
  let txt = `REN (${MODO})  ${new Date().toISOString()}\nServidor: ${URL_BASE || "(sin red)"}\n\n`;
  let fallidas = 0;
  for (const [id, nombre, fn] of CASOS[MODO]) {
    const crudo = [];
    let res;
    try { res = await fn(crudo); } catch (e) { res = fallo(`La prueba lanzó un error: ${e.message}`); }
    if (res.estado === "FALLIDA") fallidas++;
    console.log(`\n${res.estado.padEnd(12)} ${id}  ${nombre}\n             ${res.detalle}`);
    if (crudo.length) console.log(crudo.map((c) => "  " + c).join("\n"));
    filas.push([id, nombre, res.estado, res.detalle]);
    txt += `== ${id} ${nombre}\nResultado: ${res.estado} - ${res.detalle}\n${crudo.map((c) => "  " + c).join("\n")}\n\n`;
  }
  const base = path.join(salida, `rendimiento-${MODO}-${ETIQUETA}`);
  const celda = (v) => '"' + String(v).replace(/"/g, '""') + '"';
  fs.writeFileSync(base + ".csv", "\ufeff" + filas.map((f) => f.map(celda).join(";")).join("\r\n"));
  fs.writeFileSync(base + ".txt", txt);
  console.log(`\nResultados en ${base}.csv y ${base}.txt`);
  process.exit(fallidas ? 1 : 0);
})();