/**
 * INT-SERVIDOR: pruebas de integración del servidor por HTTP. No simula nada:
 * le pega a un servidor real (tu index.js local o el de Render) con archivos reales.
 *
 * Uso (desde la carpeta functions, con el servidor ya levantado):
 *   node pruebas/integracion-servidor.js http://localhost:3000
 *   node pruebas/integracion-servidor.js https://asistente-backend-qfhg.onrender.com
 *
 * Opciones:
 *   --sin-ocr        corre solo los casos que no llegan a OCR.space (no gasta cuota)
 *   etiqueta         segundo argumento opcional para nombrar la carpeta de resultados
 *
 * Variable de entorno: FOTOS_SERVIDOR (o FOTOS_COMPRESION) = carpeta con el lote de fotos.
 */
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const URL_BASE = (process.argv[2] || process.env.URL_SERVIDOR || "http://localhost:3000").replace(/\/+$/, "");
const SIN_OCR = process.argv.includes("--sin-ocr");
const argEtiqueta = process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : null;
const ETIQUETA = argEtiqueta || (/localhost|127\.0\.0\.1/.test(URL_BASE) ? "local" : "render");
const CARPETA_FOTOS = process.env.FOTOS_SERVIDOR || process.env.FOTOS_COMPRESION || "";
const CARPETA_ARCHIVOS = path.join(__dirname, "archivos-servidor");
const CARPETA_SALIDA = path.join("resultados-servidor", ETIQUETA);
const TIMEOUT_MS = 90000; // Render dormido puede tardar casi un minuto en responder

// ---------- utilidades ----------
const ok = (detalle) => ({ estado: "APROBADA", detalle });
const fallo = (detalle) => ({ estado: "FALLIDA", detalle });
const noEval = (detalle) => ({ estado: "NO EVALUABLE", detalle });
const omitida = (detalle) => ({ estado: "OMITIDA", detalle });
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function pedir(registro, metodo, ruta, { cuerpo, cabeceras, descripcion } = {}) {
  const r = { metodo, ruta, descripcion: descripcion || "", status: null, contentType: "", ms: 0, texto: "", json: null, error: null };
  const t0 = Date.now();
  try {
    const resp = await fetch(URL_BASE + ruta, { method: metodo, body: cuerpo, headers: cabeceras, signal: AbortSignal.timeout(TIMEOUT_MS) });
    r.status = resp.status;
    r.contentType = resp.headers.get("content-type") || "";
    r.texto = await resp.text();
    if (r.contentType.includes("application/json")) {
      try { r.json = JSON.parse(r.texto); } catch { /* queda null */ }
    }
  } catch (e) {
    r.error = e.name === "TimeoutError" ? `sin respuesta en ${TIMEOUT_MS / 1000} s` : `${e.message}${e.cause ? " (" + (e.cause.code || e.cause.message) + ")" : ""}`;
  }
  r.ms = Date.now() - t0;
  registro.push(r);
  return r;
}

function formulario(campo, buffer, nombre, tipo) {
  const f = new FormData();
  f.append(campo, new Blob([buffer], { type: tipo }), nombre);
  return f;
}

const esHtml = (r) => r.contentType.includes("text/html");
const resumen = (r) => {
  const t = r.json?.error || r.json?.message || r.texto || "";
  return String(t).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
};
// OCR.space no atendió (cuota, caída): la prueba no mide al servidor, no se cuenta como fallo
const ocrCaido = (r) => r.status === 429 || (r.status >= 500 && /status code 429|ECONNRESET|ENOTFOUND|ETIMEDOUT|timeout of/i.test(r.texto));

function palabras(t) {
  return t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
}
function comparar(esperado, recibido) {
  const esp = palabras(esperado);
  const rec = palabras(recibido);
  const bolsa = new Map();
  for (const w of esp) bolsa.set(w, (bolsa.get(w) || 0) + 1);
  let coinciden = 0;
  for (const w of rec) {
    if ((bolsa.get(w) || 0) > 0) { bolsa.set(w, bolsa.get(w) - 1); coinciden++; }
  }
  return {
    acierto: esp.length ? (coinciden / esp.length) * 100 : 0,
    ruido: rec.length ? ((rec.length - coinciden) / rec.length) * 100 : 100,
  };
}

// ---------- archivos de prueba (se crean de verdad y quedan guardados para revisarlos) ----------
async function prepararArchivos() {
  fs.mkdirSync(CARPETA_ARCHIVOS, { recursive: true });
  const f = {};
  f.txt = path.join(CARPETA_ARCHIVOS, "no-es-imagen.txt");
  fs.writeFileSync(f.txt, "Esto es un archivo de texto, no una imagen.\n");

  f.corrupta = path.join(CARPETA_ARCHIVOS, "corrupta.jpg");
  const origen = CARPETA_FOTOS && path.join(CARPETA_FOTOS, "fayol-base.jpg");
  if (origen && fs.existsSync(origen)) {
    fs.writeFileSync(f.corrupta, fs.readFileSync(origen).subarray(0, 2000)); // solo la cabecera de una foto real
    f.origenCorrupta = "primeros 2000 bytes de fayol-base.jpg";
  } else {
    const buf = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#888" } }).jpeg().toBuffer();
    fs.writeFileSync(f.corrupta, buf.subarray(0, 600));
    f.origenCorrupta = "JPEG generado y cortado a 600 bytes (no había foto del lote)";
  }

  const real = CARPETA_FOTOS && path.join(CARPETA_FOTOS, "sin-texto.jpg");
  if (real && fs.existsSync(real)) {
    f.sinTexto = real;
    f.origenSinTexto = "foto real sin-texto.jpg";
  } else {
    f.sinTexto = path.join(CARPETA_ARCHIVOS, "hoja-en-blanco.jpg");
    const buf = await sharp({ create: { width: 1240, height: 1754, channels: 3, background: "#ffffff" } }).jpeg().toBuffer();
    fs.writeFileSync(f.sinTexto, buf);
    f.origenSinTexto = "imagen blanca generada por código (no hay sin-texto.jpg en el lote)";
  }
  return f;
}

// ---------- casos ----------
function evaluarRechazo(r, codigos, esperadoTexto) {
  if (ocrCaido(r)) return noEval(`OCR.space no atendió el pedido: ${resumen(r)}`);
  if (r.error) return fallo(`Sin respuesta: ${r.error}`);
  if (!codigos.includes(r.status)) {
    return fallo(`Respondió ${r.status}${esHtml(r) ? " con una página HTML (la app no la puede leer)" : ""}: ${resumen(r)}. Se esperaba ${esperadoTexto}`);
  }
  if (!r.json || !r.json.error) return fallo(`Respondió ${r.status} pero no en JSON con el campo "error"`);
  return ok(`Respondió ${r.status} en JSON: ${resumen(r)}`);
}

async function enviarFoto(reg, nombre) {
  const ruta = path.join(CARPETA_FOTOS, nombre);
  if (!CARPETA_FOTOS || !fs.existsSync(ruta)) return { falta: `no encuentro ${nombre} en la carpeta de fotos (FOTOS_SERVIDOR)` };
  const r = await pedir(reg, "POST", "/ocr-upload", {
    cuerpo: formulario("file", fs.readFileSync(ruta), nombre, "image/jpeg"),
    descripcion: `${nombre} (${(fs.statSync(ruta).size / 1024).toFixed(0)} KB), campo "file"`,
  });
  return r;
}

function casoCortada(nombre) {
  return async (reg) => {
    const r = await enviarFoto(reg, nombre);
    if (r.falta) return noEval(r.falta);
    if (ocrCaido(r)) return noEval(`OCR.space no atendió el pedido: ${resumen(r)}`);
    if (r.error) return fallo(`Sin respuesta: ${r.error}`);
    if (r.status === 400 && r.json?.suggestion) return ok(`${nombre}: rechazada con 400 y sugerencia: ${r.json.suggestion}`);
    if (r.status === 200) return fallo(`${nombre}: el servidor la aceptó y devolvió ${(r.json?.text || "").length} caracteres (debía rechazarla por cortada)`);
    return fallo(`${nombre}: respondió ${r.status}: ${resumen(r)}. Se esperaba 400 con "suggestion"`);
  };
}

const casos = [
  { id: "01", nombre: "Consultar la raíz /", ocr: false, esperado: "200 con message y endpoints", async correr(reg) {
    const r = await pedir(reg, "GET", "/");
    if (r.error) return fallo(`Sin respuesta: ${r.error}`);
    if (r.status !== 200) return fallo(`Respondió ${r.status}`);
    if (!r.json?.message || !Array.isArray(r.json.endpoints) || !r.json.endpoints.some((e) => e.includes("/ocr-upload"))) return fallo("Respondió 200 pero sin message o sin la lista de endpoints");
    return ok("200 con message y endpoints");
  } },
  { id: "02", nombre: "Enviar sin archivo", ocr: false, esperado: "400 en JSON con error", async correr(reg) {
    const f = new FormData();
    f.append("texto", "no hay archivo");
    const r = await pedir(reg, "POST", "/ocr-upload", { cuerpo: f, descripcion: "multipart sin archivo (solo un campo de texto)" });
    return evaluarRechazo(r, [400], "400");
  } },
  { id: "03", nombre: "Enviar JSON en vez de un formulario con archivo", ocr: false, esperado: "400 en JSON con error", async correr(reg) {
    const r = await pedir(reg, "POST", "/ocr-upload", { cuerpo: JSON.stringify({ hola: "mundo" }), cabeceras: { "Content-Type": "application/json" }, descripcion: "cuerpo JSON" });
    return evaluarRechazo(r, [400], "400");
  } },
  { id: "04", nombre: "Enviar el archivo en un campo con otro nombre", ocr: false, esperado: "400 en JSON con error", async correr(reg, arch) {
    const buf = fs.readFileSync(arch.corrupta);
    const r = await pedir(reg, "POST", "/ocr-upload", { cuerpo: formulario("imagen", buf, "foto.jpg", "image/jpeg"), descripcion: 'archivo en el campo "imagen" (el servidor espera "file")' });
    return evaluarRechazo(r, [400], "400");
  } },
  { id: "05", nombre: "Enviar un archivo que no es imagen (.txt)", ocr: false, esperado: "400 o 415 en JSON con error", async correr(reg, arch) {
    const r = await pedir(reg, "POST", "/ocr-upload", { cuerpo: formulario("file", fs.readFileSync(arch.txt), "no-es-imagen.txt", "text/plain"), descripcion: "no-es-imagen.txt como file" });
    return evaluarRechazo(r, [400, 415], "400 o 415 (error del pedido, no del servidor)");
  } },
  { id: "06", nombre: "Enviar una imagen corrupta", ocr: false, esperado: "400 o 415 en JSON con error", async correr(reg, arch) {
    const r = await pedir(reg, "POST", "/ocr-upload", { cuerpo: formulario("file", fs.readFileSync(arch.corrupta), "corrupta.jpg", "image/jpeg"), descripcion: `corrupta.jpg (${arch.origenCorrupta})` });
    return evaluarRechazo(r, [400, 415], "400 o 415 (error del pedido, no del servidor)");
  } },
  { id: "07", nombre: "Consultar rutas que no existen", ocr: false, esperado: "404 en las dos", async correr(reg) {
    const a = await pedir(reg, "GET", "/ruta-que-no-existe");
    const b = await pedir(reg, "GET", "/ocr-upload", { descripcion: "GET a la ruta que solo acepta POST" });
    if (a.error || b.error) return fallo(`Sin respuesta: ${a.error || b.error}`);
    return a.status === 404 && b.status === 404 ? ok("404 en las dos") : fallo(`/ruta-que-no-existe respondió ${a.status} y GET /ocr-upload respondió ${b.status}`);
  } },
  { id: "08", nombre: "Enviar una foto buena (fayol-base.jpg)", ocr: true, esperado: "200 y texto con acierto >= 90% y ruido <= 10%", async correr(reg) {
    const r = await enviarFoto(reg, "fayol-base.jpg");
    if (r.falta) return noEval(r.falta);
    if (ocrCaido(r)) return noEval(`OCR.space no atendió el pedido: ${resumen(r)}`);
    if (r.error) return fallo(`Sin respuesta: ${r.error}`);
    if (r.status !== 200) return fallo(`Respondió ${r.status}: ${resumen(r)}`);
    const txt = path.join(CARPETA_FOTOS, "fayol-base.txt");
    if (!fs.existsSync(txt)) return noEval("falta fayol-base.txt");
    const c = comparar(fs.readFileSync(txt, "utf8"), r.json?.text || "");
    const campos = Object.keys(r.json || {}).join(", ");
    const detalle = `Acierto ${c.acierto.toFixed(0)}% (mín. 90), ruido ${c.ruido.toFixed(0)}% (máx. 10). Campos de la respuesta: ${campos}`;
    return c.acierto >= 90 && c.ruido <= 10 ? ok(detalle) : fallo(detalle);
  } },
  { id: "09", nombre: "Enviar la foto más pesada (plan-lejos.jpg, 3,3 MB)", ocr: true, esperado: "sin 413 ni error del servidor; imagen enviada < 1 MB", async correr(reg) {
    const r = await enviarFoto(reg, "plan-lejos.jpg");
    if (r.falta) return noEval(r.falta);
    if (ocrCaido(r)) return noEval(`OCR.space no atendió el pedido: ${resumen(r)}`);
    if (r.error) return fallo(`Sin respuesta: ${r.error}`);
    if (r.status === 413) return fallo(`Error de tamaño (413): ${resumen(r)}`);
    if (r.status >= 500) return fallo(`Error del servidor (${r.status}): ${resumen(r)}`);
    if (r.status === 200) {
      const kb = parseInt(r.json?.imageSize, 10);
      if (Number.isFinite(kb) && kb >= 1024) return fallo(`Aceptada, pero informa una imagen enviada de ${kb} KB (debe ser < 1024 KB)`);
      return ok(`Aceptada. ${r.json?.imageSize ? "Imagen enviada: " + r.json.imageSize : "La respuesta no informa el tamaño enviado"}`);
    }
    return ok(`Rechazo controlado (${r.status}) por el contenido, no por el tamaño: ${resumen(r)}`);
  } },
  { id: "10", nombre: "Enviar una imagen sin texto", ocr: true, esperado: "400 con 'No se detectó texto'", async correr(reg, arch) {
    const r = await pedir(reg, "POST", "/ocr-upload", { cuerpo: formulario("file", fs.readFileSync(arch.sinTexto), path.basename(arch.sinTexto), "image/jpeg"), descripcion: arch.origenSinTexto });
    if (ocrCaido(r)) return noEval(`OCR.space no atendió el pedido: ${resumen(r)}`);
    if (r.error) return fallo(`Sin respuesta: ${r.error}`);
    if (r.status === 400 && /No se detect/i.test(r.json?.error || "")) return ok(`400: ${r.json.error} (${arch.origenSinTexto})`);
    if (r.status === 200) return fallo(`Respondió 200 y devolvió ${(r.json?.text ?? "").length} caracteres de texto (${arch.origenSinTexto})`);
    return fallo(`Respondió ${r.status}: ${resumen(r)} (${arch.origenSinTexto})`);
  } },
  { id: "11", nombre: "Enviar una foto cortada (liderazgo-cortado.jpg)", ocr: true, esperado: "400 con suggestion", correr: casoCortada("liderazgo-cortado.jpg") },
  { id: "12", nombre: "Enviar una foto cortada (plan-cortado.jpg)", ocr: true, esperado: "400 con suggestion", correr: casoCortada("plan-cortado.jpg") },
];

// ---------- ejecución ----------
function celda(v) { return '"' + String(v).replace(/"/g, '""') + '"'; }

(async () => {
  console.log(`Servidor: ${URL_BASE}   Etiqueta: ${ETIQUETA}${SIN_OCR ? "   (sin OCR)" : ""}`);
  const aCorrer = casos.filter((c) => !(SIN_OCR && c.ocr));
  console.log(`Llamadas a OCR.space previstas: ${aCorrer.filter((c) => c.ocr).length} (y los casos 05 y 06 pueden gastar una más si el servidor no valida antes)`);

  const calentamiento = [];
  const cal = await pedir(calentamiento, "GET", "/");
  console.log(`Calentamiento: GET / ${cal.error ? "falló: " + cal.error : "respondió " + cal.status} en ${cal.ms} ms\n`);
  if (cal.error) { console.error("No hay servidor respondiendo en esa dirección. Se cancela."); process.exit(2); }

  const arch = await prepararArchivos();
  fs.mkdirSync(CARPETA_SALIDA, { recursive: true });
  const filas = [["id", "prueba", "estado", "esperado", "detalle", "ms"]];
  let detalleTxt = `INT-SERVIDOR  ${new Date().toISOString()}\nServidor: ${URL_BASE}\nCalentamiento GET /: ${cal.status} en ${cal.ms} ms\n\n`;
  const cuenta = { APROBADA: 0, FALLIDA: 0, "NO EVALUABLE": 0, OMITIDA: 0 };

  for (const c of casos) {
    const reg = [];
    let res;
    if (SIN_OCR && c.ocr) res = omitida("no se corrió por --sin-ocr");
    else {
      try { res = await c.correr(reg, arch); } catch (e) { res = fallo(`La prueba lanzó un error: ${e.message}`); }
      if (c.ocr) await pausa(1500);
    }
    cuenta[res.estado]++;
    const id = `INT-SERVIDOR-${c.id}`;
    const ms = reg.reduce((s, r) => s + r.ms, 0);
    console.log(`${res.estado.padEnd(12)} ${id}  ${c.nombre}\n             ${res.detalle}  (${ms} ms)`);
    filas.push([id, c.nombre, res.estado, c.esperado, res.detalle, ms]);
    detalleTxt += `== ${id} ${c.nombre}\nEsperado: ${c.esperado}\nResultado: ${res.estado} - ${res.detalle}\n`;
    for (const r of reg) {
      detalleTxt += `  > ${r.metodo} ${r.ruta} ${r.descripcion ? "[" + r.descripcion + "]" : ""}\n    status: ${r.status ?? "sin respuesta"}  tipo: ${r.contentType}  tiempo: ${r.ms} ms${r.error ? "  error: " + r.error : ""}\n    cuerpo: ${r.texto.slice(0, 600).replace(/\s+/g, " ")}\n`;
    }
    detalleTxt += "\n";
  }

  const total = casos.length;
  const linea = `${cuenta.APROBADA} aprobadas, ${cuenta.FALLIDA} fallidas, ${cuenta["NO EVALUABLE"]} no evaluables, ${cuenta.OMITIDA} omitidas, de ${total}.`;
  console.log("\n" + linea);
  detalleTxt += linea + "\n";
  const base = path.join(CARPETA_SALIDA, `resultados-servidor-${ETIQUETA}`);
  fs.writeFileSync(base + ".csv", "\ufeff" + filas.map((f) => f.map(celda).join(";")).join("\r\n"));
  fs.writeFileSync(base + ".txt", detalleTxt);
  console.log(`Resultados en ${base}.csv y ${base}.txt`);
  process.exit(cuenta.FALLIDA > 0 ? 1 : 0);
})();