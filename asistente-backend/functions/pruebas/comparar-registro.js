// Compara el texto completo que devolvió el servidor en cada foto con el texto esperado de su hoja.
//
// Uso:
//   node pruebas/comparar-registro.js "C:\ruta\registro-render.txt" "C:\ruta\carpeta-con-los-txt"
//   node pruebas/comparar-registro.js "C:\ruta\registro-render.txt" "C:\ruta\plan.txt"      (una sola hoja)
//
// registro-render.txt es el registro copiado del panel de Render (pestaña Logs). Se buscan las
// líneas que contienen FOTO_TEXTO (las imprime el servidor con DUMP_TEXT=1). Cada una es una foto,
// en el orden en que llegaron.
//
// Si le pasás una carpeta, usa todos los .txt que tenga (uno por hoja, con el texto esperado).
// Como el registro no dice de qué hoja era cada foto, el script elige la hoja que más se parece
// al texto devuelto y lo muestra en la columna "hoja". Revisá que coincida con la hoja que fotografiaste.
// Usa la misma cuenta de acierto y ruido que integracion-lote.js.

const fs = require("node:fs");
const path = require("node:path");

const [, , RUTA_LOG, RUTA_ESPERADO] = process.argv;
if (!RUTA_LOG || !RUTA_ESPERADO || !fs.existsSync(RUTA_LOG) || !fs.existsSync(RUTA_ESPERADO)) {
  console.log('Uso: node pruebas/comparar-registro.js "registro-render.txt" "carpeta-con-los-txt (o un solo .txt)"');
  process.exit(1);
}

const UMBRAL_ACIERTO = 0.9;
const UMBRAL_RUIDO = 0.1;
const UMBRAL_ORDEN = 0.9; // criterio nuevo: al menos 90% de las palabras en el mismo orden que la hoja

function palabras(texto) {
  return texto.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
}
function contar(lista) {
  const c = new Map();
  for (const p of lista) c.set(p, (c.get(p) || 0) + 1);
  return c;
}
function comparar(esp, obt) {
  const ce = contar(esp), co = contar(obt);
  let coinciden = 0;
  for (const [p, n] of ce) coinciden += Math.min(n, co.get(p) || 0);
  return {
    acierto: esp.length ? coinciden / esp.length : 0,
    ruido: obt.length ? (obt.length - coinciden) / obt.length : 0,
  };
}

// Orden: qué parte del texto esperado aparece en la MISMA secuencia en lo que devolvió el servidor
// (subsecuencia común más larga de palabras). Si los renglones llegan mezclados, baja mucho,
// aunque el acierto por palabras siga en 100%.
function orden(esp, obt) {
  if (esp.length === 0 || obt.length === 0) return 0;
  let previa = new Array(obt.length + 1).fill(0);
  for (let i = 1; i <= esp.length; i++) {
    const actual = new Array(obt.length + 1).fill(0);
    for (let j = 1; j <= obt.length; j++) {
      actual[j] = esp[i - 1] === obt[j - 1] ? previa[j - 1] + 1 : Math.max(previa[j], actual[j - 1]);
    }
    previa = actual;
  }
  return previa[obt.length] / esp.length;
}

// ---------- Hojas esperadas ----------
const hojas = [];
if (fs.statSync(RUTA_ESPERADO).isDirectory()) {
  for (const f of fs.readdirSync(RUTA_ESPERADO).filter((x) => x.toLowerCase().endsWith(".txt")).sort()) {
    const texto = fs.readFileSync(path.join(RUTA_ESPERADO, f), "utf8").replace(/^\uFEFF/, "");
    hojas.push({ nombre: path.parse(f).name, palabras: palabras(texto) });
  }
} else {
  const texto = fs.readFileSync(RUTA_ESPERADO, "utf8").replace(/^\uFEFF/, "");
  hojas.push({ nombre: path.parse(RUTA_ESPERADO).name, palabras: palabras(texto) });
}
if (hojas.length === 0) { console.log("No hay archivos .txt con el texto esperado."); process.exit(1); }

// ---------- Fotos del registro ----------
const fotos = [];
for (const linea of fs.readFileSync(RUTA_LOG, "utf8").split(/\r?\n/)) {
  const i = linea.indexOf("FOTO_TEXTO ");
  if (i < 0) continue;
  try {
    fotos.push({ ok: true, ...JSON.parse(linea.slice(i + "FOTO_TEXTO ".length).trim()) });
  } catch {
    fotos.push({ ok: false, motivo: "línea cortada o ilegible" });
  }
}
if (fotos.length === 0) { console.log("No se encontró ninguna línea FOTO_TEXTO en el registro."); process.exit(1); }

console.log(`Hojas esperadas: ${hojas.map((h) => `${h.nombre} (${h.palabras.length} palabras)`).join(", ")}`);
console.log(`Criterio: acierto >= ${UMBRAL_ACIERTO * 100}%, ruido <= ${UMBRAL_RUIDO * 100}% y orden >= ${UMBRAL_ORDEN * 100}%\n`);
console.log("n   hoja".padEnd(22) + "bytes".padEnd(10) + "palabras".padEnd(10) + "acierto".padEnd(9) + "ruido".padEnd(7) + "orden".padEnd(8) + "empieza".padEnd(9) + "termina".padEnd(9) + "resultado");

let completas = 0;
fotos.forEach((f, idx) => {
  if (!f.ok) { console.log(String(idx + 1).padEnd(4) + f.motivo); return; }
  const obt = palabras(f.texto || "");
  // Elige la hoja con la que más coincide
  let mejor = null;
  for (const h of hojas) {
    const r = comparar(h.palabras, obt);
    if (!mejor || r.acierto > mejor.r.acierto) mejor = { h, r };
  }
  const { h, r } = mejor;
  const empieza = obt.slice(0, 2).join(" ") === h.palabras.slice(0, 2).join(" ");
  const termina = obt.slice(-4).join(" ") === h.palabras.slice(-4).join(" ");
  const ord = orden(h.palabras, obt);
  const cumple = r.acierto >= UMBRAL_ACIERTO && r.ruido <= UMBRAL_RUIDO;
  const enOrden = ord >= UMBRAL_ORDEN;
  if (cumple && enOrden) completas++;
  const etiqueta = cumple ? (enOrden ? "COMPLETA Y EN ORDEN" : "COMPLETA PERO DESORDENADA") : "INCOMPLETA";
  console.log(
    `${String(idx + 1).padEnd(4)}${h.nombre}`.padEnd(22) + String(f.bytes ?? "").padEnd(10) + String(obt.length).padEnd(10) +
    `${Math.round(r.acierto * 100)}%`.padEnd(9) + `${Math.round(r.ruido * 100)}%`.padEnd(7) + `${Math.round(ord * 100)}%`.padEnd(8) +
    (empieza ? "sí" : "no").padEnd(9) + (termina ? "sí" : "no").padEnd(9) + etiqueta
  );
});
console.log(`\n${completas} de ${fotos.length} fotos completas y en orden.`);
console.log("Las fotos rechazadas con aviso no aparecen acá: se anotan aparte, a mano.");