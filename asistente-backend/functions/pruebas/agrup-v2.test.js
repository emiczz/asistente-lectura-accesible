// Pruebas del agrupamiento nuevo (hueco entre renglones + renglones cortados por el borde).
// Se corren con:  node --test pruebas
const test = require("node:test");
const assert = require("node:assert/strict");
const { clusterAndFilterText } = require(process.env.INDEX_PATH || "../index.js");

const FOTO = 1800;

// Un renglón como los que devuelve OCR.space: una palabra que ocupa todo el renglón.
// Por defecto mide 300 x 30 (igual que en agrup.test.js).
function renglon(texto, x, y, ancho = 300, alto = 30) {
  return { LineText: texto, Words: [{ WordText: texto, Left: x, Top: y, Width: ancho, Height: alto }] };
}
const ocr = (renglones) => ({ ParsedResults: [{ TextOverlay: { Lines: renglones } }] });

// Un párrafo de 6 renglones, uno debajo de otro (separados 40 px)
const parrafo = (x, y0, prefijo = "p") =>
  Array.from({ length: 6 }, (_, i) => renglon(`${prefijo}${i + 1}`, x, y0 + i * 40, 900));

test("un documento sin texto ajeno no pierde ningún renglón", () => {
  const r = clusterAndFilterText(ocr(parrafo(300, 300)), FOTO, FOTO);
  assert.equal(r.discardedLines, 0);
  assert.equal(r.text.split("\n").length, 6);
});

test("devuelve los renglones de arriba hacia abajo aunque lleguen desordenados", () => {
  const r = clusterAndFilterText(
    ocr([renglon("tercera", 300, 380, 900), renglon("primera", 300, 300, 900), renglon("segunda", 300, 340, 900)]),
    FOTO, FOTO
  );
  assert.equal(r.text, "primera\nsegunda\ntercera");
});

test("el espacio normal entre párrafos (3 alturas de letra) NO parte el documento", () => {
  // Segundo párrafo 90 px más abajo del final del primero (3 renglones de alto)
  const doc = [...parrafo(300, 300, "a"), ...parrafo(300, 300 + 6 * 40 + 60, "b")];
  const r = clusterAndFilterText(ocr(doc), FOTO, FOTO);
  assert.equal(r.discardedLines, 0);
  assert.equal(r.text.split("\n").length, 12);
});

test("el texto ajeno separado por un hueco grande se descarta", () => {
  const doc = [...parrafo(300, 300), renglon("AJENO", 300, 1400, 300)];
  const r = clusterAndFilterText(ocr(doc), FOTO, FOTO);
  assert.equal(r.discardedLines, 1);
  assert.ok(!r.text.includes("AJENO"));
});

test("el texto ajeno cortado por el borde de la foto se descarta aunque esté pegado al documento", () => {
  // Renglones ajenos pegados al borde izquierdo, a la altura del documento y casi tocándolo
  const doc = [...parrafo(300, 300), renglon("ajeno1", 0, 310, 250), renglon("ajeno2", 0, 350, 250)];
  const r = clusterAndFilterText(ocr(doc), FOTO, FOTO);
  assert.ok(!r.text.includes("ajeno"));
  assert.equal(r.edgeLines, 2);
  assert.equal(r.text.split("\n").length, 6);
});

test("una foto cortada informa que casi todos los renglones tocan el borde", () => {
  // 10 renglones que llegan hasta el borde derecho (cortados) y 2 enteros
  const cortados = Array.from({ length: 10 }, (_, i) => renglon(`c${i}`, 700, 300 + i * 40, FOTO - 700));
  const enteros = [renglon("e1", 300, 700, 900), renglon("e2", 300, 740, 900)];
  const r = clusterAndFilterText(ocr([...cortados, ...enteros]), FOTO, FOTO);
  assert.ok(r.edgeLines / r.mainLines >= 0.6);
});

test("un documento normal con margen no cuenta ningún renglón en el borde", () => {
  const r = clusterAndFilterText(ocr(parrafo(300, 300)), FOTO, FOTO);
  assert.equal(r.edgeLines, 0);
  assert.equal(r.edgeLines / r.mainLines, 0);
});

test("la misma foto al doble de tamaño da el mismo resultado", () => {
  const chica = clusterAndFilterText(ocr([...parrafo(300, 300), renglon("AJENO", 300, 1400)]), FOTO, FOTO);
  const grande = clusterAndFilterText(
    ocr([
      ...parrafo(300, 300).map((l) => renglon(l.LineText, l.Words[0].Left * 2, l.Words[0].Top * 2, l.Words[0].Width * 2, 60)),
      renglon("AJENO", 600, 2800, 600, 60),
    ]),
    FOTO * 2, FOTO * 2
  );
  assert.equal(chica.text, grande.text);
  assert.equal(chica.discardedLines, grande.discardedLines);
});

test("datos incompletos del OCR no rompen la función", () => {
  assert.doesNotThrow(() => clusterAndFilterText(ocr([{ LineText: "x", Words: [] }]), FOTO, FOTO));
  assert.doesNotThrow(() => clusterAndFilterText({}, FOTO, FOTO));
  const r = clusterAndFilterText(ocr([{ LineText: "x", Words: [] }]), FOTO, FOTO);
  assert.equal(r.text, "");
});
