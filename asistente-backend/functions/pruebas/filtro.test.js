const test = require("node:test");
const assert = require("node:assert");
const { validateAndCleanText } = require("../index.js");

// Cada prueba le da un texto a validateAndCleanText y comprueba lo que devuelve:
//   r.valid = true  -> el texto se acepta
//   r.valid = false -> el texto se rechaza
//   r.text          -> el texto ya limpio

// ---------- Casos base ----------

test("UNI-FILTRO-01 texto vacío", () => {
  const r = validateAndCleanText("");
  assert.strictEqual(r.valid, false);
});

test("UNI-FILTRO-02 solo espacios", () => {
  const r = validateAndCleanText("   ");
  assert.strictEqual(r.valid, false);
});

test("UNI-FILTRO-03 frase normal", () => {
  const r = validateAndCleanText("Mañana tengo parcial de matemática");
  assert.strictEqual(r.valid, true);
});

test("UNI-FILTRO-04 otra frase normal", () => {
  const r = validateAndCleanText("Tengo que entregar el trabajo práctico el viernes");
  assert.strictEqual(r.valid, true);
});

// ---------- Texto fragmentado: debe rechazarse ----------

test("UNI-FILTRO-05 texto fragmentado", () => {
  const r = validateAndCleanText("ajk xz mn pq rt");
  assert.strictEqual(r.valid, false);
});

test("UNI-FILTRO-06 frase real con basura al final", () => {
  const r = validateAndCleanText("hola mundo xk zp qj");
  assert.strictEqual(r.valid, false);
});

// ---------- Frases con palabras cortas: deben aceptarse ----------

test("UNI-FILTRO-07 pocas palabras cortas", () => {
  const r = validateAndCleanText("Me encanta desayunar y programar a la mañana");
  assert.strictEqual(r.valid, true);
});

test("UNI-FILTRO-08 algunas palabras cortas", () => {
  const r = validateAndCleanText("Hoy fui al centro y me compré una remera en la feria");
  assert.strictEqual(r.valid, true);
});

test("UNI-FILTRO-09 palabras sospechosas cerca del límite", () => {
  const r = validateAndCleanText("Ayer fui al kiosco xk zp mn y compré unas cosas");
  assert.strictEqual(r.valid, true);
});

test("UNI-FILTRO-10 palabras cortas por encima del límite (1)", () => {
  const r = validateAndCleanText("Voy a aprender electrónica y ver cómo son los robots de las empresas más grandes");
  assert.strictEqual(r.valid, true, "Rechazó una frase normal");
});

test("UNI-FILTRO-11 palabras cortas por encima del límite (2)", () => {
  const r = validateAndCleanText("Mis viejos y yo vemos la selección y nos ponemos mal si van perdiendo");
  assert.strictEqual(r.valid, true, "Rechazó una frase normal");
});

// ---------- Limpieza del texto ----------

test("UNI-FILTRO-12 une la palabra cortada con guion", () => {
  const r = validateAndCleanText("estu-\ndiar para el final");
  assert.strictEqual(r.valid, true);
  assert.strictEqual(r.text, "estudiar para el final");
});

test("UNI-FILTRO-13 reduce los saltos de línea de más", () => {
  const r = validateAndCleanText("Fui al kiosco a comprar\n\n\nDespués pasé por lo de un amigo");
  assert.strictEqual(r.valid, true);
  assert.strictEqual(r.text, "Fui al kiosco a comprar\n\nDespués pasé por lo de un amigo");
});

test("UNI-FILTRO-14 reduce los espacios repetidos", () => {
  const r = validateAndCleanText("El viernes   salimos   a comer   algo");
  assert.strictEqual(r.valid, true);
  assert.strictEqual(r.text, "El viernes salimos a comer algo");
});

test("UNI-FILTRO-15 conserva la ñ y los acentos", () => {
  const texto = "El año que viene quiero empezar a ahorrar para comprarme una compu después de recibirme";
  const r = validateAndCleanText(texto);
  assert.strictEqual(r.valid, true);
  assert.strictEqual(r.text, texto);
});

// ---------- Textos de una hoja de estudio ----------

test("UNI-FILTRO-16 texto con fecha y números", () => {
  const r = validateAndCleanText("Hoy es 12 de octubre de 2026");
  assert.strictEqual(r.valid, true);
});

test("UNI-FILTRO-17 párrafo de varios renglones", () => {
  const texto =
    "Para el parcial de historia hay que estudiar la Revolución de Mayo.\n" +
    "También hay que leer el apunte de la semana pasada.\n" +
    "El examen es el jueves a las ocho.";
  const r = validateAndCleanText(texto);
  assert.strictEqual(r.valid, true);
});

test("UNI-FILTRO-18 consigna con signos de puntuación y acentos", () => {
  const r = validateAndCleanText(
    "¿Cómo se resuelve el ejercicio n.º 3? ¡Prestá atención a los signos, las tildes y los paréntesis! Por ejemplo: (8 + 4) / 2 = 6."
  );
  assert.strictEqual(r.valid, true);
});

test("UNI-FILTRO-19 texto de solo números", () => {
  const r = validateAndCleanText("11 3471 5555 1234");
  assert.strictEqual(r.valid, true);
});

// ---------- Casos que dependen de una decisión de diseño ----------

test("UNI-FILTRO-20 lista numerada con texto legible", () => {
  const r = validateAndCleanText("1)\n2)\n3)\nComprar pan, leche y yerba");
  assert.strictEqual(r.valid, true, "Rechazó una lista legible");
});

test("UNI-FILTRO-21 letras y números mezclados", () => {
  const r = validateAndCleanText("ajkhola mundo034");
  assert.strictEqual(r.valid, false, "Aceptó un texto sin sentido");
});