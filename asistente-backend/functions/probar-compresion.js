// Uso:  node probar-compresion.js "ruta\de\la\carpeta" antes     (o "despues"; la palabra final es opcional)
// Pasa cada foto por comprimirImagen (la misma función del servidor) y anota qué pasó.
// Uso:  node probar-compresion.js "ruta\de\la\carpeta" antes     (o "despues"; la palabra final es opcional)
// Pasa cada foto por comprimirImagen (la misma función del servidor) y anota qué pasó.
// No toca las fotos originales: guarda las comprimidas en "salida-compresion" y un resumen en resultados-compresion.csv
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const { comprimirImagen } = require(process.env.INDEX_PATH || "./index.js");
 
const LIMITE_KB = 950;      // peso máximo que queremos
const MAX_INTENTOS = 3;     // intentos máximos de bajar la calidad
const LADO_MAX = 1800;      // lado más largo permitido
 
// Mide qué tan parejo es el fondo en los 4 bordes de la foto (ya con la orientación aplicada).
// El recorte de Sharp compara cada borde con el color del punto de arriba a la izquierda y solo
// lo saca si TODO el borde se parece a ese color (diferencia de hasta 10).
async function medirBordes(buffer) {
  const { data, info } = await sharp(buffer).rotate().removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, c = info.channels;
  const px = (x, y) => [data[(y * w + x) * c], data[(y * w + x) * c + 1], data[(y * w + x) * c + 2]];
  const fondo = px(0, 0);
  const dif = (p) => Math.max(Math.abs(p[0] - fondo[0]), Math.abs(p[1] - fondo[1]), Math.abs(p[2] - fondo[2]));
  let arriba = 0, abajo = 0, izq = 0, der = 0;
  for (let x = 0; x < w; x++) { arriba = Math.max(arriba, dif(px(x, 0))); abajo = Math.max(abajo, dif(px(x, h - 1))); }
  for (let y = 0; y < h; y++) { izq = Math.max(izq, dif(px(0, y))); der = Math.max(der, dif(px(w - 1, y))); }
  const bordes = [arriba, abajo, izq, der];
  return { recortables: bordes.filter((v) => v <= 10).length, menor: Math.min(...bordes) };
}
 
const forma = (w, h) => (w > h ? "horizontal" : w < h ? "vertical" : "cuadrada");
 
(async () => {
  const carpeta = process.argv[2];
  if (!carpeta) return console.log('Uso: node probar-compresion.js "ruta\\de\\la\\carpeta"');
  const etiqueta = process.argv[3] || "";
  const sufijo = etiqueta ? "-" + etiqueta : "";
  const salida = "salida-compresion" + sufijo;
  fs.mkdirSync(salida, { recursive: true });
 
  const todos = fs.readdirSync(carpeta).filter((f) => fs.statSync(path.join(carpeta, f)).isFile()).sort();
  const archivos = todos.filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
  const ignorados = todos.filter((f) => !archivos.includes(f));
  const filas = [];
 
  for (const nombre of archivos) {
    const buffer = fs.readFileSync(path.join(carpeta, nombre));
    const fila = { archivo: nombre, peso_original_KB: Math.round(buffer.length / 1024) };
    try {
      const meta = await sharp(buffer).metadata();
      fila.ancho_original = meta.width;
      fila.alto_original = meta.height;
      fila.orientacion_EXIF = meta.orientation || "sin dato";
 
      const t0 = Date.now();
      const r = await comprimirImagen(buffer);
      fila.tiempo_ms = Date.now() - t0;
 
      const mf = await sharp(r.buffer).metadata();
      fila.ancho_final = mf.width;
      fila.alto_final = mf.height;
      fila.peso_final_KB = Math.round(r.buffer.length / 1024);
      fila.intentos = r.intentos;
      fila.redujo_a_1200 = r.redujoResolucion ? "sí" : "no";
 
      // Recorte de bordes: cuánto le saca solo el recorte, medido en los puntitos de la foto original
      const soloRecorte = await sharp(buffer).trim({ threshold: 10 }).toBuffer({ resolveWithObject: true });
      fila.recorte_ancho_px = meta.width - soloRecorte.info.width;
      fila.recorte_alto_px = meta.height - soloRecorte.info.height;
 
      const b = await medirBordes(buffer);
      fila.bordes_recortables = b.recortables;   // de 4; si es 0, el recorte no puede actuar
      fila.variacion_borde_menor = b.menor;      // tiene que ser 10 o menos para que se recorte ese borde
 
      // Orientación: si la foto trae la marca de giro (5 a 8), la función tendría que cambiarle la forma (vertical <-> horizontal)
      const gira = meta.orientation >= 5 && meta.orientation <= 8;
      fila.orientacion_ok = gira
        ? (forma(soloRecorte.info.width, soloRecorte.info.height) !== forma(mf.width, mf.height) ? "sí" : "NO (sale de costado)")
        : "no aplica";
 
      fila.estado = fila.peso_final_KB < LIMITE_KB && r.intentos <= MAX_INTENTOS && Math.max(mf.width, mf.height) <= LADO_MAX ? "OK" : "REVISAR";
      fs.writeFileSync(path.join(salida, path.parse(nombre).name + "-comprimida.jpg"), r.buffer);
    } catch (e) {
      fila.estado = "ERROR: " + e.message;
    }
    filas.push(fila);
  }
 
  console.table(filas);
  const columnas = ["archivo","peso_original_KB","ancho_original","alto_original","orientacion_EXIF","ancho_final","alto_final","peso_final_KB","intentos","redujo_a_1200","recorte_ancho_px","recorte_alto_px","bordes_recortables","variacion_borde_menor","orientacion_ok","tiempo_ms","estado"];
  const csv = [columnas.join(";"), ...filas.map((f) => columnas.map((c) => f[c] ?? "").join(";"))].join("\n");
  fs.writeFileSync("resultados-compresion" + sufijo + ".csv", "\ufeff" + csv);
 
  const ok = filas.filter((f) => f.estado === "OK").length;
  const resumen = `${ok} de ${filas.length} fotos cumplen (menos de ${LIMITE_KB} KB, hasta ${MAX_INTENTOS} intentos y lado máximo de ${LADO_MAX}).`;
  console.log("\n" + resumen);
 
  // Si se indicó una etiqueta (antes / despues), también se guarda la tabla en un .txt dentro de "pruebas"
  if (etiqueta) {
    
    const txt = [columnas.join(" | "), ...filas.map((f) => columnas.map((c) => f[c] ?? "").join(" | ")), "", resumen].join("\n");
    fs.writeFileSync("resultado-compresion-" + etiqueta + ".txt", txt);
  }
  if (ignorados.length) {
    console.log("\nArchivos que NO se procesaron (formato no soportado): " + ignorados.join(", "));
    if (ignorados.some((f) => /\.hei[cf]$/i.test(f))) console.log("Los .heic/.heif no los lee Sharp: sacá las fotos en JPEG o convertilas.");
  }
  console.log("\nLas fotos comprimidas están en la carpeta '" + salida + "' y el resumen en resultados-compresion" + sufijo + ".csv" + (etiqueta ? " y resultado-compresion-" + etiqueta + ".txt" : ""));
})();
 