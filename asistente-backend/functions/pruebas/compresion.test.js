const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");
const { comprimirImagen } = require(process.env.INDEX_PATH || "../index.js");
const CARPETA_FOTOS = process.env.FOTOS_COMPRESION || path.join(__dirname, "fotos");
const kb = (buf) => buf.length / 1024;
function buscarFoto(numero) {
  if (!fs.existsSync(CARPETA_FOTOS)) {
    throw new Error(`No existe la carpeta de fotos: ${CARPETA_FOTOS}. Indicá su ruta con la variable FOTOS_COMPRESION`);
  }
  const archivos = fs.readdirSync(CARPETA_FOTOS);
  const patron = new RegExp(`(?<!\\d)${numero}(?!\\d)`);
  const nombre = archivos.find((f) => /\.(jpe?g|png|webp)$/i.test(f) && patron.test(f));
  if (!nombre) {
    throw new Error(`No encontré la foto de la prueba ${numero} en ${CARPETA_FOTOS}. Archivos: ${archivos.join(", ")}`);
  }
  return fs.readFileSync(path.join(CARPETA_FOTOS, nombre));
}
test("UNI-COMPRES-01 imagen de gran tamaño queda por debajo de 950 KB", { timeout: 60000 }, async () => {
  const entrada = buscarFoto("01");
  const r = await comprimirImagen(entrada);
  assert.ok(kb(r.buffer) < 950, `Pesó ${kb(r.buffer).toFixed(0)} KB (la original pesaba ${kb(entrada).toFixed(0)} KB)`);
});
test("UNI-COMPRES-02 imagen pequeña no se agranda", { timeout: 60000 }, async () => {
  const entrada = buscarFoto("02");
  const original = await sharp(entrada).metadata();
  const r = await comprimirImagen(entrada);
  const final = await sharp(r.buffer).metadata();
  const largoOriginal = Math.max(original.width, original.height);
  const cortoOriginal = Math.min(original.width, original.height);
  const largoFinal = Math.max(final.width, final.height);
  const cortoFinal = Math.min(final.width, final.height);
  assert.ok(largoFinal <= largoOriginal, `Lado largo: ${largoOriginal} pasó a ${largoFinal}`);
  assert.ok(cortoFinal <= cortoOriginal, `Lado corto: ${cortoOriginal} pasó a ${cortoFinal}`);
});
test("UNI-COMPRES-03 imagen de un solo color no falla (imagen generada por código)", { timeout: 60000 }, async () => {
  const entrada = await sharp({ create: { width: 1000, height: 1000, channels: 3, background: { r: 255, g: 255, b: 255 } } }).jpeg().toBuffer();
  const r = await comprimirImagen(entrada);
  const meta = await sharp(r.buffer).metadata();
  assert.ok(r.buffer.length > 0);
  assert.ok(meta.width > 0 && meta.height > 0);
});
test("UNI-COMPRES-04 orientación de una foto girada: sale derecha (EXIF)", { timeout: 60000 }, async (t) => {
  const entrada = buscarFoto("04");
  const original = await sharp(entrada).metadata();
  if (!original.orientation || original.orientation < 5) {
    t.skip(`La foto no trae marca de rotación (orientación: ${original.orientation || "sin dato"}), no se puede evaluar`);
    return;
  }
  const r = await comprimirImagen(entrada);
  const final = await sharp(r.buffer).metadata();
  const originalHorizontal = original.width > original.height;
  const finalHorizontal = final.width > final.height;
  assert.notStrictEqual(finalHorizontal, originalHorizontal, `La foto entró de ${original.width}x${original.height} (orientación ${original.orientation}) y salió de ${final.width}x${final.height}, sin girar`);
});
test("UNI-COMPRES-05 recorte de bordes uniformes de la foto", { timeout: 60000 }, async () => {
  const entrada = buscarFoto("05");
  const original = await sharp(entrada).metadata();
  const r = await comprimirImagen(entrada);
  const final = await sharp(r.buffer).metadata();
  const largoOriginal = Math.max(original.width, original.height);
  const cortoOriginal = Math.min(original.width, original.height);
  const largoFinal = Math.max(final.width, final.height);
  const cortoFinal = Math.min(final.width, final.height);
  const escala = Math.min(1, 1800 / largoOriginal);
  const largoSinRecorte = Math.round(largoOriginal * escala);
  const cortoSinRecorte = Math.round(cortoOriginal * escala);
  const otraProporcion = Math.abs(cortoFinal / largoFinal - cortoOriginal / largoOriginal) > 0.01;
  const masChica = largoFinal < largoSinRecorte - 1 || cortoFinal < cortoSinRecorte - 1;
  assert.ok(otraProporcion || masChica, `No se recortó: quedó de ${final.width}x${final.height} y sin recorte sería ${largoSinRecorte}x${cortoSinRecorte} (lado largo x lado corto)`);
});