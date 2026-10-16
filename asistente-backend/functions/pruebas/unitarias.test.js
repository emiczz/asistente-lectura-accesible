const test = require("node:test");
const assert = require("node:assert");
const { validateAndCleanText, clusterAndFilterText } = require("../index.js");

// ---------- Ayudas para armar respuestas de OCR inventadas ----------
const linea = (texto, left, top, ancho = 300, alto = 30) => ({
  LineText: texto,
  Words: [{ WordText: texto, Left: left, Top: top, Width: ancho, Height: alto }],
});
const ocr = (lineas) => ({ ParsedResults: [{ TextOverlay: { Lines: lineas } }] });

// =====================================================================
// 1.1  validateAndCleanText
// =====================================================================

test("U-01 texto vacío", () => {
  assert.strictEqual(validateAndCleanText("").valid, false);
});

test("U-02 solo espacios", () => {
  assert.strictEqual(validateAndCleanText("   ").valid, false);
});

test("U-03 frase normal", () => {
  assert.strictEqual(validateAndCleanText("Hola mundo esta es una prueba").valid, true);
});

test("U-04 texto fragmentado", () => {
  assert.strictEqual(validateAndCleanText("ajk xz mn pq rt").valid, false);
});

test("U-05 palabras cortas comunes (Los niños son más altos)", () => {
  const r = validateAndCleanText("Los niños son más altos");
  assert.strictEqual(r.valid, true, "Rechazó una frase legible como fragmentada");
});

test("U-06 otra frase con palabras cortas (Mis dos hijos van al mar)", () => {
  const r = validateAndCleanText("Mis dos hijos van al mar");
  assert.strictEqual(r.valid, true, "Rechazó una frase legible como fragmentada");
});

test("U-07 frase corta con palabras de la lista", () => {
  assert.strictEqual(validateAndCleanText("El sol sale por el este").valid, true);
});

test("U-08 une palabra cortada con guion al final del renglón", () => {
  const r = validateAndCleanText("pala-\nbra cortada");
  assert.strictEqual(r.text, "palabra cortada");
});

test("U-09 reduce los saltos de línea de más", () => {
  const r = validateAndCleanText("hola mundo\n\n\n\nesta es una prueba");
  assert.strictEqual(r.text, "hola mundo\n\nesta es una prueba");
});

test("U-10 reduce los espacios dobles", () => {
  const r = validateAndCleanText("hola   mundo");
  assert.strictEqual(r.text, "hola mundo");
});

test("U-11 solo números", () => {
  assert.strictEqual(validateAndCleanText("123 456 789").valid, true);
});

test("U-12 conserva acentos y ñ", () => {
  const r = validateAndCleanText("Año nuevo, vida nueva");
  assert.strictEqual(r.valid, true);
  assert.strictEqual(r.text, "Año nuevo, vida nueva");
});

// =====================================================================
// 1.2  clusterAndFilterText
// =====================================================================

const bloque = [
  linea("Primera linea del texto", 100, 100),
  linea("Segunda linea del texto", 100, 150),
  linea("Tercera linea del texto", 100, 200),
];

test("U-13 sin líneas", () => {
  const r = clusterAndFilterText({ ParsedResults: [] }, 1000, 1400);
  assert.strictEqual(r.text, "");
  assert.strictEqual(r.discardedLines, 0);
});

test("U-14 una sola línea", () => {
  const r = clusterAndFilterText(ocr([linea("Una sola linea", 100, 100)]), 1000, 1400);
  assert.strictEqual(r.text, "Una sola linea");
  assert.strictEqual(r.discardedLines, 0);
});

test("U-15 ordena las líneas de arriba hacia abajo", () => {
  const r = clusterAndFilterText(
    ocr([linea("tercera", 100, 300), linea("primera", 100, 100), linea("segunda", 100, 200)]),
    1000, 1400
  );
  assert.strictEqual(r.text, "primera\nsegunda\ntercera");
});

test("U-16 descarta una patente aislada en la esquina lejana", () => {
  const r = clusterAndFilterText(ocr([...bloque, linea("ABC123", 800, 1300)]), 1000, 1400);
  assert.strictEqual(r.discardedLines, 1, "Debía descartar la patente aislada");
  assert.ok(!r.text.includes("ABC123"));
});

test("U-17 descarta texto ajeno a media distancia (decisión de diseño)", () => {
  const r = clusterAndFilterText(ocr([...bloque, linea("ABC123", 500, 700)]), 1000, 1400);
  assert.strictEqual(r.discardedLines, 1, "No descartó el texto ajeno a media foto");
});

test("U-18 con dos grupos lejanos se queda con el de más caracteres", () => {
  const grupoA = [
    linea("AAAA AAAA AAAA", 0, 0, 100, 20),
    linea("AAAA AAAA AAAA", 0, 30, 100, 20),
    linea("AAAA AAAA AAAA", 0, 60, 100, 20),
  ];
  const grupoB = [linea("BB", 900, 1350, 100, 20), linea("BB", 900, 1380, 100, 20)];
  const r = clusterAndFilterText(ocr([...grupoA, ...grupoB]), 1000, 1400);
  assert.strictEqual(r.totalGroups, 2);
  assert.strictEqual(r.discardedLines, 2);
  assert.ok(!r.text.includes("BB"));
});

test("U-19 junta las líneas de varias páginas", () => {
  const r = clusterAndFilterText(
    {
      ParsedResults: [
        { TextOverlay: { Lines: [linea("pagina uno", 100, 100)] } },
        { TextOverlay: { Lines: [linea("pagina dos", 100, 150)] } },
      ],
    },
    1000, 1400
  );
  assert.strictEqual(r.text, "pagina uno\npagina dos");
});

test("U-20a línea con la lista de palabras vacía no rompe", () => {
  assert.doesNotThrow(() =>
    clusterAndFilterText(ocr([{ LineText: "x", Words: [] }]), 1000, 1400)
  );
});

test("U-20b línea sin la propiedad Words no rompe", () => {
  assert.doesNotThrow(() =>
    clusterAndFilterText(ocr([{ LineText: "x" }]), 1000, 1400)
  );
});

test("U-21 el resultado no depende de la resolución de la imagen", () => {
  const armar = (k) => [
    linea("Primera linea del texto", 100 * k, 100 * k, 300 * k, 30 * k),
    linea("Segunda linea del texto", 100 * k, 150 * k, 300 * k, 30 * k),
    linea("Tercera linea del texto", 100 * k, 200 * k, 300 * k, 30 * k),
    linea("ABC123", 800 * k, 1300 * k, 300 * k, 30 * k),
  ];
  const a = clusterAndFilterText(ocr(armar(1)), 1000, 1400);
  const b = clusterAndFilterText(ocr(armar(2)), 2000, 2800);
  assert.strictEqual(a.discardedLines, b.discardedLines);
  assert.strictEqual(a.text, b.text);
});