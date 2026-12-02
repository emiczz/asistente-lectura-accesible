// Uso:  node correr-compresion.js "C:\ruta\a\IMAGENES DOCUMENTO"
//
// Corre TODAS las pruebas de compresión en las 3 configuraciones, sin tocar tu index.js:
//   1) sin .rotate(), umbral de recorte 10    (cómo estaba al principio)
//   2) con .rotate(), umbral de recorte 10    (después de corregir la orientación)
//   3) con .rotate(), umbral de recorte 50    (configuración final)
// Todo lo que genera queda dentro de la carpeta "resultados-compresion".
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
 
const fotos = process.argv[2];
if (!fotos || !fs.existsSync(fotos)) {
  console.log('Uso: node correr-compresion.js "C:\\ruta\\a\\la\\carpeta-de-fotos"');
  process.exit(1);
}
 
const aqui = __dirname;
const original = fs.readFileSync(path.join(aqui, "index.js"), "utf8");
const reRotate = /^[ \t]*(\/\/\s*)?\.rotate\(\)[ \t]*$/m;
const reTrim = /\.trim\(\s*\{\s*threshold:\s*\d+\s*\}\s*\)/;
if (!reRotate.test(original) || !reTrim.test(original)) {
  console.log("No encontré las líneas .rotate() y .trim({ threshold: ... }) dentro de comprimirImagen en index.js.");
  process.exit(1);
}
 
const salida = path.join(aqui, "resultados-compresion");
const variantes = path.join(salida, "variantes");
fs.mkdirSync(variantes, { recursive: true });
 
const configs = [
  { n: 1, nombre: "1-sin-rotate-umbral10", rotate: false, umbral: 10 },
  { n: 2, nombre: "2-con-rotate-umbral10", rotate: true, umbral: 10 },
  { n: 3, nombre: "3-con-rotate-umbral50", rotate: true, umbral: 50 },
];
 
const resumen = [];
for (const c of configs) {
  // Copia de index.js con la configuración de esta corrida (el index.js real no se toca)
  const texto = original
    .replace(reRotate, c.rotate ? "      .rotate()" : "      //.rotate()")
    .replace(reTrim, `.trim({ threshold: ${c.umbral} })`);
  const archivo = path.join(variantes, `index-${c.n}.js`);
  fs.writeFileSync(archivo, texto);
  const env = { ...process.env, INDEX_PATH: archivo, FOTOS_COMPRESION: fotos, NO_COLOR: "1" };
 
  // a) Pruebas con código y con fotos (compresion.test.js)
  const t = spawnSync(process.execPath, ["--test", "--test-reporter=spec", path.join(aqui, "pruebas", "compresion.test.js")], { env, encoding: "utf8" });
  const textoPruebas = (t.stdout || "") + (t.stderr || "");
  fs.writeFileSync(path.join(salida, `${c.nombre}-pruebas.txt`), textoPruebas, "utf8");
  const pasan = (textoPruebas.match(/ℹ pass (\d+)/) || [])[1];
  const fallan = (textoPruebas.match(/ℹ fail (\d+)/) || [])[1];
  const salteadas = (textoPruebas.match(/ℹ skipped (\d+)/) || [])[1];
 
  // b) Tabla de fotos (probar-compresion.js), con la carpeta actual = resultados-compresion
  const s = spawnSync(process.execPath, [path.join(aqui, "probar-compresion.js"), fotos, c.nombre], { env, cwd: salida, encoding: "utf8" });
  if (s.status !== 0) console.log("Error en el script de fotos:", (s.stderr || "").slice(0, 400));
 
  resumen.push(`${c.nombre}: pruebas aprobadas ${pasan}, desaprobadas ${fallan}, salteadas ${salteadas}`);
}
 
console.log("\nListo. Resumen:");
resumen.forEach((r) => console.log("  " + r));
console.log("\nTodo quedó en la carpeta: " + salida);