// =====================================================================================
// CAMBIO PARA index.js  (agrupamiento nuevo + rechazo de fotos cortadas)
//
// 1) Reemplazá la función clusterAndFilterText completa por la de abajo
//    (con su comentario de arriba) y poné las 3 constantes justo antes de ella.
// 2) En la ruta /ocr-upload, justo después de
//        const segmentation = clusterAndFilterText(data, imageWidth, imageHeight);
//    pegá el bloque "FOTO CORTADA" que está al final de este archivo.
// 3) El resto de index.js no cambia.
// =====================================================================================

// Un hueco vacío de hasta 4 alturas de letra entre renglones sigue siendo "el mismo bloque".
// (Con 3 se partían los documentos con mucho espacio entre párrafos.)
const FACTOR_HUECO = 4;
// Un renglón que llega a menos del 1% del borde de la foto está cortado por el encuadre.
const MARGEN_BORDE = 0.01;
// Si el 60% o más de los renglones del bloque principal tocan el borde, la foto está cortada.
const RATIO_CORTADA = 0.6;

/**
 * Agrupa los renglones por el ESPACIO VACÍO que hay entre ellos (medido en alturas de letra),
 * se queda con el bloque que tiene más texto y descarta los renglones cortados por el borde
 * de la foto (no se pueden leer completos).
 */
function clusterAndFilterText(ocrResult, imageWidth, imageHeight) {
  const allLines = [];
  for (const result of ocrResult.ParsedResults || []) {
    const lines = result.TextOverlay?.Lines || [];
    allLines.push(...lines.filter((l) => Array.isArray(l.Words) && l.Words.length > 0));
  }

  if (allLines.length === 0) {
    return { text: "", filtered: false, discardedLines: 0, mainLines: 0, edgeLines: 0 };
  }

  const lineBoxes = allLines.map((line) => {
    const left = Math.min(...line.Words.map((w) => w.Left));
    const right = Math.max(...line.Words.map((w) => w.Left + w.Width));
    const top = Math.min(...line.Words.map((w) => w.Top));
    const bottom = Math.max(...line.Words.map((w) => w.Top + w.Height));
    return { text: line.LineText, left, right, top, bottom, charCount: line.LineText.length };
  });

  // Alto típico de letra de la foto: la mediana de los renglones (no la afectan unos pocos raros)
  const alturas = lineBoxes.map((l) => l.bottom - l.top).sort((a, b) => a - b);
  const mitad = Math.floor(alturas.length / 2);
  const alturaTipica = alturas.length % 2 ? alturas[mitad] : (alturas[mitad - 1] + alturas[mitad]) / 2;
  // Si por algún motivo el alto es 0, se usa una referencia razonable para no juntar nada
  const umbral = (alturaTipica > 0 ? alturaTipica : imageHeight * 0.02) * FACTOR_HUECO;

  // Union-Find: junta renglones cuyo hueco vacío es menor al umbral (directa o indirectamente)
  const n = lineBoxes.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  function find(x) {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  }
  function union(a, b) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  }

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = lineBoxes[i];
      const b = lineBoxes[j];
      // Hueco horizontal y vertical entre las dos cajas (0 si se superponen)
      const huecoX = Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right));
      const huecoY = Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom));
      if (Math.hypot(huecoX, huecoY) < umbral) union(i, j);
    }
  }

  const groups = {};
  for (let i = 0; i < n; i++) {
    const root = find(i);
    if (!groups[root]) groups[root] = [];
    groups[root].push(lineBoxes[i]);
  }

  // Nos quedamos con el grupo que tiene MÁS texto en total
  let mainGroup = null;
  let maxChars = 0;
  for (const key in groups) {
    const totalChars = groups[key].reduce((sum, l) => sum + l.charCount, 0);
    if (totalChars > maxChars) {
      maxChars = totalChars;
      mainGroup = groups[key];
    }
  }

  if (!mainGroup) {
    return { text: "", filtered: false, discardedLines: 0, mainLines: 0, edgeLines: 0 };
  }

  // Renglones cortados por el borde de la foto: no se leen (ni se cuentan como texto del documento)
  const margenPx = imageWidth * MARGEN_BORDE;
  const dentro = mainGroup.filter((l) => l.left > margenPx && l.right < imageWidth - margenPx);
  const edgeLines = mainGroup.length - dentro.length;

  // Ordenamos de arriba hacia abajo, como se lee normalmente
  dentro.sort((a, b) => a.top - b.top);

  const filteredText = dentro.map((l) => l.text).join("\n");
  const discardedLines = n - dentro.length;

  return {
    text: filteredText,
    filtered: discardedLines > 0,
    discardedLines,
    totalGroups: Object.keys(groups).length,
    mainLines: mainGroup.length,
    edgeLines,
  };
}

/* ----------------------------- FOTO CORTADA (pegar en la ruta) -----------------------------

    // Foto cortada: si la mayoría de los renglones del bloque principal llegan hasta el borde
    // de la foto, parte del texto quedó afuera del encuadre. Se rechaza para que se saque otra.
    if (segmentation.mainLines > 0 && segmentation.edgeLines / segmentation.mainLines >= RATIO_CORTADA) {
      console.warn(`⚠️ Foto cortada: ${segmentation.edgeLines} de ${segmentation.mainLines} renglones tocan el borde`);
      return res.status(400).json({
        error: "La foto parece estar cortada",
        suggestion: "Aleja un poco el celular para que toda la hoja quede dentro de la foto y vuelve a sacarla",
      });
    }

   Y en la respuesta final, dentro de "segmentation", se puede sumar:  edgeLines: segmentation.edgeLines || 0
---------------------------------------------------------------------------------------------- */
