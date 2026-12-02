const test = require("node:test");
const assert = require("node:assert");
const { clusterAndFilterText } = require("../index.js");

// ---------------------------------------------------------------------
// Cómo leer estas pruebas
// ---------------------------------------------------------------------
// La foto es un cuadrado de 1000 x 1000. Cada renglón se ubica con dos números:
//   x = cuánto se corre hacia la derecha (0 = pegado a la izquierda)
//   y = cuánto baja desde arriba        (0 = pegado arriba)
// Entonces: (100, 100) es arriba a la izquierda y (700, 900) es abajo a la derecha.
//
// La función recibe lo que devuelve el OCR y devuelve:
//   r.text            -> el texto que se queda, de arriba hacia abajo
//   r.discardedLines  -> cuántos renglones descartó por estar lejos del texto principal
//   r.totalGroups     -> cuántos grupos de renglones armó
// ---------------------------------------------------------------------

// renglon(texto, x, y) crea un renglón como los que devuelve OCR.space (por defecto mide 300 x 30).
const renglon = (texto, x, y, ancho = 300, alto = 30) => ({
  LineText: texto,
  Words: [{ WordText: texto, Left: x, Top: y, Width: ancho, Height: alto }],
});
// ocr(renglones) arma la respuesta completa del OCR con una sola página.
const ocr = (renglones) => ({ ParsedResults: [{ TextOverlay: { Lines: renglones } }] });

const FOTO = 1000; // ancho y alto de la foto

// El texto ajeno: el título de otra hoja que se coló en la foto (no es parte de lo que se quiere leer).
const AJENO = "Matemática - Unidad 4";

// El texto principal: tres renglones pegados, arriba a la izquierda.
const textoPrincipal = [
  renglon("La Revolución de Mayo empezó en 1810", 100, 100),
  renglon("El Cabildo Abierto se reunió el 22 de mayo", 100, 150),
  renglon("La Primera Junta asumió el 25 de mayo", 100, 200),
];

// ---------- Casos base ----------

test("UNI-AGRUP-01 sin renglones", () => {
  const r = clusterAndFilterText({ ParsedResults: [] }, FOTO, FOTO);
  assert.strictEqual(r.text, "");
  assert.strictEqual(r.discardedLines, 0);
});

test("UNI-AGRUP-02 un solo renglón", () => {
  const r = clusterAndFilterText(ocr([renglon("Una sola linea", 100, 100)]), FOTO, FOTO);
  assert.strictEqual(r.text, "Una sola linea");
  assert.strictEqual(r.discardedLines, 0);
});

test("UNI-AGRUP-03 ordena los renglones de arriba hacia abajo", () => {
  // Se los damos desordenados: el de más abajo primero.
  const r = clusterAndFilterText(
    ocr([renglon("tercera", 100, 300), renglon("primera", 100, 100), renglon("segunda", 100, 200)]),
    FOTO, FOTO
  );
  assert.strictEqual(r.text, "primera\nsegunda\ntercera");
});

// ---------- Texto ajeno al texto principal ----------

test("UNI-AGRUP-04 descarta un renglón de otra hoja en la esquina de abajo a la derecha", () => {
  // El renglón ajeno está en la esquina opuesta al texto: lo más lejos posible.
  const r = clusterAndFilterText(ocr([...textoPrincipal, renglon(AJENO, 700, 900)]), FOTO, FOTO);
  assert.strictEqual(r.discardedLines, 1, "Debía descartar el renglón de otra hoja");
  assert.ok(!r.text.includes(AJENO));
});

test("UNI-AGRUP-05 descarta un renglón de otra hoja a media distancia (decisión de diseño)", () => {
  // El renglón ajeno está en el medio de la foto, ni pegado ni en la otra punta.
  const r = clusterAndFilterText(ocr([...textoPrincipal, renglon(AJENO, 500, 500)]), FOTO, FOTO);
  assert.strictEqual(r.discardedLines, 1, "No descartó el renglón de otra hoja a media distancia");
});

test("UNI-AGRUP-06 con dos grupos lejanos se queda con el que tiene más caracteres", () => {
  // Grupo grande arriba a la izquierda (3 renglones largos) y grupo chico abajo a la derecha
  // (2 renglones cortos, como anotaciones de otra hoja).
  const grupoGrande = [
  renglon("La Revolución de Mayo empezó en 1810", 50, 0, 100, 20),
  renglon("El Cabildo Abierto se reunió el 22 de mayo", 50, 30, 100, 20),
  renglon("La Primera Junta asumió el 25 de mayo", 50, 60, 100, 20),
];
const grupoChico = [
  renglon("Tarea para el viernes", 800, 950, 100, 20),
  renglon("Leer el capítulo tres", 800, 980, 100, 20),
];
  const r = clusterAndFilterText(ocr([...grupoGrande, ...grupoChico]), FOTO, FOTO);
  assert.strictEqual(r.totalGroups, 2);
  assert.strictEqual(r.discardedLines, 2);
  assert.ok(!r.text.includes("Tarea"));
});

// ---------- Tamaño de la foto ----------

test("UNI-AGRUP-07 el resultado es el mismo con una foto del doble de tamaño", () => {
  // Misma escena en dos tamaños: una foto de 1000 x 1000 y otra de 2000 x 2000 (todo multiplicado por 2).
  const armar = (k) => [
    renglon("Traer la autorización firmada", 100 * k, 100 * k, 300 * k, 30 * k),
    renglon("para el viaje al acuario", 100 * k, 150 * k, 300 * k, 30 * k),
    renglon("en Rosario.", 100 * k, 200 * k, 300 * k, 30 * k),
    // Un renglón de otra hoja, lejos del texto principal.
    renglon("Para el lunes traer un mapa político de Argentina.", 700 * k, 900 * k, 300 * k, 30 * k),
  ];
  const chica = clusterAndFilterText(ocr(armar(1)), FOTO, FOTO);
  const grande = clusterAndFilterText(ocr(armar(2)), FOTO * 2, FOTO * 2);
  assert.strictEqual(chica.discardedLines, grande.discardedLines);
  assert.strictEqual(chica.text, grande.text);
});