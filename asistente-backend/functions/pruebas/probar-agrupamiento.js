// Prueba el agrupamiento SIN volver a llamar a OCR.space.
//
// Uso:
//   node pruebas/probar-agrupamiento.js "C:\ruta\al\lote" [carpetaDeVolcados]
//
// Necesita:
//   - la carpeta del lote, con los textos esperados (plan-base.txt, fayol-base.txt, liderazgo-base.txt)
//   - la carpeta "debug-ocr" con un .json por foto (se genera arrancando el servidor con DUMP_OCR=1
//     y corriendo el lote una vez; cada .json guarda lo que contestó OCR.space y el tamaño de la imagen)
//
// Para cada foto aplica distintas formas de agrupar y muestra acierto/ruido de cada una.
// Las variantes "centro" son la lógica actual del servidor (distancia entre centros de renglón,
// como fracción de la diagonal). Las variantes "hueco" miden el espacio libre entre renglones,
// en múltiplos del alto de letra.

const fs = require("node:fs");
const path = require("node:path");

const LOTE = process.argv[2];
const DUMP = process.argv[3] || "debug-ocr";

if (!LOTE || !fs.existsSync(LOTE) || !fs.existsSync(DUMP)) {
  console.log('Uso: node pruebas/probar-agrupamiento.js "C:\\ruta\\al\\lote" [carpetaDeVolcados]');
  console.log("Faltó la carpeta del lote o la carpeta de volcados (" + DUMP + ").");
  process.exit(1);
}

const UMBRAL_ACIERTO = 0.9;
const UMBRAL_RUIDO = 0.1;

// Diccionario opcional (para detectar palabras cortadas al final de renglón).
// Instalalo solo para esta prueba, desde la carpeta functions:
//   npm install an-array-of-spanish-words --no-save
let DICCIONARIO = null;
try {
  const lista = require("an-array-of-spanish-words");
  DICCIONARIO = new Set((Array.isArray(lista) ? lista : lista.default || [])
    .map((x) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()));
} catch {
  console.log("(Sin diccionario: la columna 'fin no-palabra' va a salir vacía. Ver instrucciones arriba.)\n");
}

// Mira la última palabra de cada renglón. Cuenta solo las que son minúsculas, de 3 letras o más,
// y devuelve cuántas se evaluaron y cuántas NO están en el diccionario.
function finesNoPalabra(renglones) {
  if (!DICCIONARIO) return null;
  let evaluadas = 0, noPalabra = 0;
  for (const l of renglones) {
    const toks = l.text.trim().split(/\s+/);
    const ultimo = toks[toks.length - 1] || "";
    const letras = ultimo.replace(/[^\p{L}]/gu, "");
    if (letras.length < 3 || /^\p{Lu}/u.test(ultimo.replace(/^[^\p{L}]+/u, ""))) continue;
    evaluadas++;
    const w = letras.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if (!DICCIONARIO.has(w)) noPalabra++;
  }
  return { evaluadas, noPalabra };
}

// ---------- Comparación (la misma que usa integracion-lote.js) ----------
function palabras(texto) {
  return texto.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
}
function contar(lista) {
  const c = new Map();
  for (const p of lista) c.set(p, (c.get(p) || 0) + 1);
  return c;
}
function comparar(esperado, obtenido) {
  const esp = palabras(esperado), obt = palabras(obtenido);
  const ce = contar(esp), co = contar(obt);
  let coinciden = 0;
  for (const [p, n] of ce) coinciden += Math.min(n, co.get(p) || 0);
  return {
    acierto: esp.length ? coinciden / esp.length : 0,
    ruido: obt.length ? (obt.length - coinciden) / obt.length : 0,
  };
}

// ---------- Renglones con su caja ----------
function lineasDe(data) {
  const salida = [];
  for (const r of data.ParsedResults || []) {
    for (const l of r.TextOverlay?.Lines || []) {
      if (!Array.isArray(l.Words) || l.Words.length === 0) continue;
      const left = Math.min(...l.Words.map((w) => w.Left));
      const right = Math.max(...l.Words.map((w) => w.Left + w.Width));
      const top = Math.min(...l.Words.map((w) => w.Top));
      const bottom = Math.max(...l.Words.map((w) => w.Top + w.Height));
      salida.push({ text: l.LineText, left, right, top, bottom,
        cx: (left + right) / 2, cy: (top + bottom) / 2, chars: l.LineText.length });
    }
  }
  return salida;
}

function mediana(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Une renglones "cercanos" (Union-Find) y devuelve el grupo con más texto
function grupoPrincipal(lineas, sonCercanos) {
  const n = lineas.length;
  const padre = Array.from({ length: n }, (_, i) => i);
  const raiz = (x) => { while (padre[x] !== x) { padre[x] = padre[padre[x]]; x = padre[x]; } return x; };
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (sonCercanos(lineas[i], lineas[j])) {
        const a = raiz(i), b = raiz(j);
        if (a !== b) padre[a] = b;
      }
    }
  }
  const grupos = new Map();
  for (let i = 0; i < n; i++) {
    const r = raiz(i);
    if (!grupos.has(r)) grupos.set(r, []);
    grupos.get(r).push(lineas[i]);
  }
  let principal = [], max = 0;
  for (const g of grupos.values()) {
    const total = g.reduce((s, l) => s + l.chars, 0);
    if (total > max) { max = total; principal = g; }
  }
  return principal;
}

// ---------- Variantes ----------
const tocaBorde = (l, w, margen) => l.left <= w * margen || l.right >= w * (1 - margen);

const centro = (f) => ({
  nombre: `centro ${f}`,
  cercanos: (ls, w, h) => {
    const umbral = Math.hypot(w, h) * f;
    return (a, b) => Math.hypot(a.cx - b.cx, a.cy - b.cy) < umbral;
  },
});
// k = hueco máximo (en alto de letra) para considerar dos renglones del mismo bloque.
// margenBorde = si está, además se descartan los renglones pegados al borde de la foto.
const hueco = (k, margenBorde) => ({
  nombre: `hueco ${k}` + (margenBorde ? `+b${Math.round(margenBorde * 100)}` : ""),
  margenBorde,
  cercanos: (ls) => {
    const umbral = mediana(ls.map((l) => l.bottom - l.top)) * k;
    return (a, b) => {
      const gx = Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right));
      const gy = Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom));
      return Math.hypot(gx, gy) < umbral;
    };
  },
});

const variantes = [centro(0.3), centro(0.1), hueco(3), hueco(4), hueco(5), hueco(4, 0.01), hueco(4, 0.03), hueco(5, 0.03)];

const pct = (x) => String(Math.round(x * 100)).padStart(3);

// ---------- Programa principal ----------
const archivos = fs.readdirSync(DUMP).filter((f) => f.endsWith(".json")).sort();
if (archivos.length === 0) { console.log("No hay .json en " + DUMP); process.exit(1); }

console.log("TABLA 1. Cada celda: acierto/ruido en %  (APR = cumple 90% y 10%)\n");
console.log("foto".padEnd(22) + variantes.map((v) => v.nombre.padEnd(14)).join(""));

const aprobadas = variantes.map(() => 0);
const ajenoAprobadas = variantes.map(() => 0);
let evaluadas = 0, ajenoTotal = 0;
const bordes = []; // para la tabla 2

for (const archivo of archivos) {
  const nombre = path.parse(archivo).name;
  const documento = nombre.split("-")[0];
  const rutaTxt = path.join(LOTE, `${documento}-base.txt`);
  if (!fs.existsSync(rutaTxt)) { console.log(nombre.padEnd(22) + "falta " + documento + "-base.txt"); continue; }
  const esperado = fs.readFileSync(rutaTxt, "utf8").replace(/^\uFEFF/, "");
  const { data, imageWidth, imageHeight } = JSON.parse(fs.readFileSync(path.join(DUMP, archivo), "utf8"));
  const lineas = lineasDe(data);
  const esCortada = nombre.includes("cortado");
  const esAjeno = nombre.includes("ajeno");

  let fila = nombre.padEnd(22);
  variantes.forEach((v, idx) => {
    let g = grupoPrincipal(lineas, v.cercanos(lineas, imageWidth, imageHeight));
    if (v.margenBorde) g = g.filter((l) => !tocaBorde(l, imageWidth, v.margenBorde));
    const texto = [...g].sort((a, b) => a.top - b.top).map((l) => l.text).join("\n");
    const r = comparar(esperado, texto);
    const cumple = r.acierto >= UMBRAL_ACIERTO && r.ruido <= UMBRAL_RUIDO;
    fila += (`${pct(r.acierto)}/${pct(r.ruido)}${cumple ? " APR" : "    "}`).padEnd(14);
    if (!esCortada && cumple) aprobadas[idx]++;
    if (esAjeno && cumple) ajenoAprobadas[idx]++;
  });
  if (!esCortada) evaluadas++;
  if (esAjeno) ajenoTotal++;
  console.log(fila);

  // Tabla 2: qué parte de los renglones del bloque principal (hueco 4) toca el borde, con 3 márgenes
  const g4 = grupoPrincipal(lineas, hueco(4).cercanos(lineas, imageWidth, imageHeight));
  const parte = (margen, lado) => g4.length ? g4.filter((l) => (lado === "izq" ? l.left <= imageWidth * margen : lado === "der" ? l.right >= imageWidth * (1 - margen) : tocaBorde(l, imageWidth, margen))).length / g4.length : 0;
  const interior = g4.filter((l) => !tocaBorde(l, imageWidth, 0.01));
  const fin = finesNoPalabra(interior);
  bordes.push({ fin, nombre, todas: lineas.length ? lineas.filter((l) => tocaBorde(l, imageWidth, 0.01)).length / lineas.length : 0,
    b1: parte(0.01), b3: parte(0.03), b5: parte(0.05), izq3: parte(0.03, "izq"), der3: parte(0.03, "der"), n: g4.length });
}

console.log("\nResumen por variante (sin contar las fotos 'cortado'):");
variantes.forEach((v, i) => {
  console.log(`  ${v.nombre.padEnd(14)} aprobadas ${aprobadas[i]} de ${evaluadas}   ajeno aprobadas ${ajenoAprobadas[i]} de ${ajenoTotal}`);
});

console.log("\nTABLA 2. Renglones del bloque principal (hueco 4) que tocan el borde de la foto (para la regla de 'cortado')");
console.log("foto".padEnd(22) + "todas(1%)  1%    3%    5%    izq3%  der3%  renglones  fin no-palabra (evaluados)");
for (const b of bordes) {
  const fin = b.fin ? `${pct(b.fin.noPalabra / Math.max(1, b.fin.evaluadas))}%  (${b.fin.evaluadas})` : "-";
  console.log(b.nombre.padEnd(22) + `${pct(b.todas)}%      ${pct(b.b1)}%  ${pct(b.b3)}%  ${pct(b.b5)}%  ${pct(b.izq3)}%   ${pct(b.der3)}%   ${String(b.n).padEnd(9)}  ${fin}`);
}
console.log("\nLa variante buena aprueba las fotos de ajeno SIN perder ninguna de las demás.");
console.log("En la tabla 2, las fotos 'cortado' tendrían que mostrar un porcentaje alto (en 'borde' o en 'fin no-palabra') y las demás, cercano a 0.");