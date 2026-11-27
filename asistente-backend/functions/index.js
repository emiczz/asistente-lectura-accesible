const express = require("express");
const axios = require("axios");
const FormData = require("form-data");
const multer = require("multer");
const cors = require("cors");
const sharp = require("sharp");
require("dotenv").config();

const app = express();

app.use(cors());

app.use((req, res, next) => {
  const type = req.headers["content-type"] || "";
  if (type.startsWith("multipart/form-data")) {
    next();
  } else {
    express.json()(req, res, next);
  }
});

const upload = multer({ storage: multer.memoryStorage() });

/**
 * 🧩 NUEVA FUNCIÓN: Agrupar líneas de texto por cercanía y quedarse
 * solo con el grupo principal (descarta texto suelto/aislado, como
 * una patente de fondo o un número perdido en la imagen)
 */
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
/**
 * 🔍 Validar y limpiar texto fragmentado
 */
// ---- Patrones para palabras que mezclan letras y números ----
const UNIDADES = ["mm","cm","dm","m","km","mg","g","gr","kg","t","ml","cl","dl","l","lt","lts","cc","s","seg","min","h","hs","hr","c","f","ha","kmh","ms"];
const SUFIJOS_ORDINAL = ["º","ª","ro","do","to","vo","mo","no","er","ra","da","ta"];
const FORMULAS = new Set(["h2o","co2","o2","h2","n2","ch4"]);

const reUnidad = new RegExp(`^\\d+(${UNIDADES.join("|")})[23]?$`, "i"); // 10cm, 130cm, 5kg, 10m2, 100kmh
const reOrdinal = new RegExp(`^\\d+(${SUFIJOS_ORDINAL.join("|")})$`, "i"); // 1ro, 2do, 3º
const reUnaLetra = /^\d*[a-z]\d*$/i; // 2x, x2, A4, 3x4 (una sola letra con números)

function numeroConLetrasValido(palabra) {
  return reUnidad.test(palabra) || reOrdinal.test(palabra) || reUnaLetra.test(palabra) || FORMULAS.has(palabra.toLowerCase());
}

const excepcionesValidas = /^(km|kg|cm|mm|ml|gr|lt|mts|hs|tv|ong|adn|etc)$/i;
const esRomano = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/i;

function esSospechosa(word) {
  const limpia = word.replace(/[^\p{L}\p{N}]/gu, "");
  if (limpia.length < 2) return false;
  const tieneLetras = /\p{L}/u.test(limpia);
  const tieneNumeros = /\d/.test(limpia);
  if (!tieneLetras) return false;                          // solo números: no es sospechosa
  if (tieneNumeros) return !numeroConLetrasValido(limpia); // mezcla: válida solo si calza con un patrón
  const tieneVocal = /[aeiouyáéíóúü]/i.test(limpia);
  const cortaConDosConsonantes = limpia.length <= 3 && /[bcdfghjklmnñpqrstvwxz]{2}$/i.test(limpia);
  return !excepcionesValidas.test(limpia) && !esRomano.test(limpia) && (!tieneVocal || cortaConDosConsonantes);
}

function validateAndCleanText(text) {
  if (!text || text.trim().length === 0) {
    return { valid: false, text: "", reason: "No se detectó texto" };
  }

  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);
  const totalChars = text.trim().length;
  const words = text.trim().split(/\s+/);
  const totalWords = words.length;

  const fragmentedWords = words.filter(esSospechosa);

  const fragmentRatio = totalWords > 0 ? fragmentedWords.length / totalWords : 0;

  const veryShortLines = lines.filter((line) => {
    const trimmed = line.trim();
    return (
      trimmed.length <= 3 &&
      !/^(el|la|de|un|en|es|si|no|ya|yo|tu|su|se|me|te|le|lo|mi|ti|al|del|por|con|sin|hay|fue|dio|van|ven|ver|\d+)$/i.test(trimmed)
    );
  });

  const shortLineRatio = lines.length > 0 ? veryShortLines.length / lines.length : 0;
  const avgCharsPerWord = totalWords > 0 ? totalChars / totalWords : 0;

  if (fragmentRatio > 0.4) {
    return {
      valid: false,
      text: text,
      reason: "El texto parece estar fragmentado o cortado",
      suggestion: "Intenta capturar menos área o acércate más al texto para que todo quede dentro del marco",
      debug: {
        fragmentedWords: fragmentedWords.length,
        fragmentRatio: Math.round(fragmentRatio * 100) + "%",
        shortLines: veryShortLines.length,
        shortLineRatio: Math.round(shortLineRatio * 100) + "%",
        avgCharsPerWord: avgCharsPerWord.toFixed(1),
        totalWords: totalWords,
      },
    };
  }

  let cleaned = text;
  cleaned = cleaned.replace(/([a-záéíóúñ])-\n([a-záéíóúñ])/gi, "$1$2");
  cleaned = cleaned.replace(/\n{3,}/g, "\n\n");
  cleaned = cleaned.replace(/  +/g, " ");

  return {
    valid: true,
    text: cleaned.trim(),
    stats: {
      words: totalWords,
      chars: totalChars,
      lines: lines.length,
      avgCharsPerWord: avgCharsPerWord.toFixed(1),
    },
  };
}

async function comprimirImagen(bufferOriginal) {
  let processedBuffer;
  let currentQuality = 85;
  let maxIterations = 3;
  let intentos = 0;

  for (let i = 0; i < maxIterations; i++) {
    intentos = i + 1;
    processedBuffer = await sharp(bufferOriginal)
      .trim({ threshold: 50 })
      .rotate()
      .greyscale()
      .normalize()
      .sharpen({ sigma: 1.0 })
      .resize(1800, 1800, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: currentQuality, mozjpeg: true })
      .toBuffer();

    const sizeKB = processedBuffer.length / 1024;
    console.log(`   Intento ${i + 1}: ${sizeKB.toFixed(0)} KB (calidad: ${currentQuality})`);

    if (sizeKB < 900) break;
    currentQuality -= 10;
  }

  const finalSizeKB = processedBuffer.length / 1024;
  console.log("✅ Imagen procesada:", finalSizeKB.toFixed(0), "KB");

  let redujoResolucion = false;
  if (finalSizeKB > 950) {
    redujoResolucion = true;
    console.warn(" Imagen aún grande, reduciendo resolución...");
    processedBuffer = await sharp(processedBuffer)
      .resize(1200, 1200, { fit: "inside" })
      .jpeg({ quality: 75, mozjpeg: true })
      .toBuffer();
    console.log("✅ Imagen re-procesada:", (processedBuffer.length / 1024).toFixed(0), "KB");
  }

  return { buffer: processedBuffer, intentos, redujoResolucion, finalSizeKB };
};

app.get("/", (req, res) => {
  res.json({
    message: "✅ API de OCR funcionando correctamente",
    endpoints: ["/ocr-upload (POST)"],
    features: [
      "OCR Engine 2",
      "Procesamiento optimizado con Sharp",
      "Segmentación por cercanía (descarta texto aislado)",
      "Validación de texto fragmentado",
      "Tamaño optimizado (<1MB)",
    ],
  });
});
async function ejecutarOCR(buffer, imageWidth, imageHeight) {
  const form = new FormData();

  form.append("file", buffer, "image.jpg");
  form.append("language", "spa");
  form.append("OCREngine", "2");
  form.append("isOverlayRequired", "true");
  form.append("detectOrientation", "true");
  form.append("scale", "true");

  const apiKey = process.env.OCR_SPACE_API_KEY;

  const resp = await axios.post(
    "https://api.ocr.space/parse/image",
    form,
    {
      headers: {
        apikey: apiKey,
        ...form.getHeaders(),
      },
      maxBodyLength: Infinity,
      timeout: 30000,
    }
  );

  const data = resp.data;

  if (data.IsErroredOnProcessing) {
    throw new Error(
      Array.isArray(data.ErrorMessage)
        ? data.ErrorMessage.join(", ")
        : data.ErrorMessage || "Error de OCR.Space"
    );
  }

  const segmentation = clusterAndFilterText(
    data,
    imageWidth,
    imageHeight
  );

  // Si la foto está cortada, girarla no va a recuperar
  // las partes de la hoja que quedaron fuera del encuadre.
  if (
    segmentation.mainLines > 0 &&
    segmentation.edgeLines / segmentation.mainLines >= RATIO_CORTADA
  ) {
    return {
      valid: false,
      fotoCortada: true,
      error: "La foto parece estar cortada",
      suggestion:
        "Alejá un poco el celular para que toda la hoja quede dentro de la foto y volvé a sacarla",
      segmentation,
      data,
    };
  }

  let rawText = segmentation.text;

  // Respaldo si OCR.Space no devuelve posiciones.
  if (!rawText) {
    rawText =
      data.ParsedResults?.map((r) => r.ParsedText).join("\n") || "";
  } else if (segmentation.filtered) {
    console.log(
      `Segmentación: se descartaron ${segmentation.discardedLines} línea(s) aislada(s) de ${segmentation.totalGroups} grupo(s)`
    );
  }

  const validation = validateAndCleanText(rawText);

  if (!validation.valid) {
    return {
      valid: false,
      error: validation.reason,
      suggestion: validation.suggestion,
      debug: validation.debug,
      segmentation,
      data,
    };
  }

  return {
    valid: true,
    validation,
    segmentation,
    data,
  };
}


app.post("/ocr-upload", upload.single("file"), async (req, res) => {
  const marcas = { inicio: Date.now() };

  const jsonOriginal = res.json.bind(res);

  res.json = (cuerpo) => {
    const partes = [];

    if (marcas.compresion) {
      partes.push(`compresion;dur=${marcas.compresion - marcas.inicio}`);
    }

    if (marcas.ocr) {
      partes.push(`ocr;dur=${marcas.ocr - marcas.compresion}`);
    }

    partes.push(`total;dur=${Date.now() - marcas.inicio}`);
    partes.push(
      `ram;desc="${Math.round(process.memoryUsage().rss / 1048576)} MB"`
    );

    res.setHeader("Server-Timing", partes.join(", "));
    console.log("", partes.join(" | "));

    return jsonOriginal(cuerpo);
  };

  try {
    if (!req.file) {
      return res.status(400).json({
        error: "No se envió ningún archivo",
      });
    }

    console.log(
      "Archivo recibido:",
      req.file.originalname,
      req.file.size,
      "bytes"
    );

    console.log("Procesando imagen (optimizado para tamaño)...");

    const {
      buffer: processedBuffer,
      finalSizeKB,
    } = await comprimirImagen(req.file.buffer);

    const metadata = await sharp(processedBuffer).metadata();
    const imageWidth = metadata.width;
    const imageHeight = metadata.height;

    marcas.compresion = Date.now();

    console.log("Enviando primera imagen a OCR Space...");

    // PRIMER INTENTO: imagen original procesada.
    let resultado = await ejecutarOCR(
      processedBuffer,
      imageWidth,
      imageHeight
    );

    let orientationRetried = false;

    // Si la foto está cortada, girarla no soluciona el problema.
    if (resultado.fotoCortada) {
      marcas.ocr = Date.now();

      return res.status(400).json({
        error: resultado.error,
        suggestion: resultado.suggestion,
      });
    }

    // SEGUNDO INTENTO: únicamente si el texto no pasó la validación.
    if (!resultado.valid) {
      console.warn(
        "Primera lectura inválida:",
        resultado.error
      );

      console.log("Girando imagen 180 grados para reintentar...");

      orientationRetried = true;

      const rotatedBuffer = await sharp(processedBuffer)
        .rotate(180)
        .jpeg({ quality: 100, mozjpeg: true })
        .toBuffer();

      resultado = await ejecutarOCR(
        rotatedBuffer,
        imageWidth,
        imageHeight
      );

      if (resultado.fotoCortada) {
        marcas.ocr = Date.now();

        return res.status(400).json({
          error: resultado.error,
          suggestion: resultado.suggestion,
        });
      }
    }

    marcas.ocr = Date.now();

    console.log(
      "RAM:",
      Math.round(process.memoryUsage().rss / 1048576),
      "MB"
    );

    // Si tampoco funcionó la segunda lectura, rechazamos la foto.
    if (!resultado.valid) {
      console.warn(
        "Los dos intentos de OCR fallaron. Último error:",
        resultado.error
      );

      return res.status(400).json({
        error: "No se pudo leer correctamente la hoja",
        suggestion:
          "Colocá la hoja en posición vertical, asegurate de que esté derecha y volvé a sacar la foto.",
        firstAttemptFailed: true,
        secondAttemptFailed: true,
        lastReason: resultado.error,
        debug: resultado.debug,
        rawText: resultado.data?.ParsedResults
          ?.map((r) => r.ParsedText)
          .join("\n") || "",
      });
    }

    const validation = resultado.validation;
    const segmentation = resultado.segmentation;

    console.log(
      orientationRetried
        ? "Texto válido después de girar la imagen 180 grados."
        : "Texto válido en el primer intento."
    );

    console.log("Texto válido y limpio:", validation.stats);

    if (process.env.DUMP_TEXT) {
      console.log(
        "FOTO_TEXTO " +
        JSON.stringify({
          archivo: req.file.originalname,
          bytes: req.file.size,
          texto: validation.text,
          orientationRetried,
        })
      );
    }

    console.log(
      "Preview:",
      validation.text.slice(0, 150) + "..."
    );

    return res.json({
      text: validation.text,
      stats: validation.stats,
      imageSize: finalSizeKB.toFixed(0) + " KB",
      segmentation: {
        filtered: segmentation.filtered,
        discardedLines: segmentation.discardedLines || 0,
        edgeLines: segmentation.edgeLines || 0,
      },
      orientationRetried,
      processed: true,
    });

  } catch (err) {
    console.error("Error en OCR upload:", err.message);

    return res.status(500).json({
      error: "Error al procesar la imagen",
      details: err.message,
    });
  }
});


const PORT = process.env.PORT || 3000;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Servidor corriendo en puerto ${PORT}`);
  });
}

module.exports = { clusterAndFilterText, validateAndCleanText, comprimirImagen };