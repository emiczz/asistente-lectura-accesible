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
function clusterAndFilterText(ocrResult, imageWidth, imageHeight) {
  // Juntamos las líneas de todas las páginas detectadas (normalmente es 1)
  const allLines = [];
  for (const result of ocrResult.ParsedResults || []) {
    const lines = result.TextOverlay?.Lines || [];
    allLines.push(...lines.filter((l) => Array.isArray(l.Words) && l.Words.length > 0));
  }

  if (allLines.length === 0) {
    return { text: "", filtered: false, discardedLines: 0 };
  }

  // Para cada línea, calculamos su "caja" (posición) y su centro
  const lineBoxes = allLines.map((line) => {
    const lefts = line.Words.map((w) => w.Left);
    const rights = line.Words.map((w) => w.Left + w.Width);
    const tops = line.Words.map((w) => w.Top);
    const bottoms = line.Words.map((w) => w.Top + w.Height);

    const left = Math.min(...lefts);
    const right = Math.max(...rights);
    const top = Math.min(...tops);
    const bottom = Math.max(...bottoms);

    return {
      text: line.LineText,
      top,
      bottom,
      centerX: (left + right) / 2,
      centerY: (top + bottom) / 2,
      charCount: line.LineText.length,
    };
  });

  // Distancia máxima para considerar dos líneas "parte del mismo grupo"
  // Se calcula en base al tamaño de la imagen, para que escale bien
  // sin importar la resolución de la foto.
  const diagonal = Math.sqrt(imageWidth ** 2 + imageHeight ** 2);
  const threshold = diagonal * 0.3;

  // Agrupamos por cercanía (Union-Find: técnica simple para "juntar"
  // elementos que están conectados entre sí, directa o indirectamente)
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
      const dx = lineBoxes[i].centerX - lineBoxes[j].centerX;
      const dy = lineBoxes[i].centerY - lineBoxes[j].centerY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < threshold) union(i, j);
    }
  }

  // Juntamos las líneas por grupo
  const groups = {};
  for (let i = 0; i < n; i++) {
    const root = find(i);
    if (!groups[root]) groups[root] = [];
    groups[root].push(lineBoxes[i]);
  }

  // Nos quedamos con el grupo que tiene MÁS texto en total
  // (no el que tiene más líneas sueltas, sino el más "sustancioso")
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
    return { text: "", filtered: false, discardedLines: 0 };
  }

  // Ordenamos de arriba hacia abajo, como se lee normalmente
  mainGroup.sort((a, b) => a.top - b.top);

  const filteredText = mainGroup.map((l) => l.text).join("\n");
  const discardedLines = n - mainGroup.length;

  return {
    text: filteredText,
    filtered: discardedLines > 0,
    discardedLines,
    totalGroups: Object.keys(groups).length,
  };
}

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
      .trim({ threshold: 10 })
      //.rotate()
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

app.post("/ocr-upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No se envió ningún archivo" });
    }

    console.log("📸 Archivo recibido:", req.file.originalname, req.file.size, "bytes");
    console.log("🔧 Procesando imagen (optimizado para tamaño)...");
    const { buffer: processedBuffer, finalSizeKB } = await comprimirImagen(req.file.buffer);
    
    // 📐 Obtenemos el tamaño real de la imagen final (lo necesitamos
    // para calcular distancias relativas en la segmentación)
    const metadata = await sharp(processedBuffer).metadata();
    const imageWidth = metadata.width;
    const imageHeight = metadata.height;

    const form = new FormData();
    form.append("file", processedBuffer, "image.jpg");
    form.append("language", "spa");
    form.append("OCREngine", "2");
    form.append("isOverlayRequired", "true"); // 🧩 Ahora SÍ pedimos posiciones
    form.append("detectOrientation", "true");
    form.append("scale", "true");
    // Nota: se quitó "isTable" porque forzaba una lectura en formato
    // tabla que fragmentaba mal el texto corrido (carteles, hojas).

    const apiKey = process.env.OCR_SPACE_API_KEY || "K87899142388957";

    console.log("📤 Enviando a OCR Space con Engine 2...");

    const resp = await axios.post("https://api.ocr.space/parse/image", form, {
      headers: {
        apikey: apiKey,
        ...form.getHeaders(),
      },
      maxBodyLength: Infinity,
      timeout: 30000,
    });

    const data = resp.data;

    if (data.IsErroredOnProcessing) {
      console.error("⚠️ OCR error:", data.ErrorMessage);
      return res.status(500).json({ error: data.ErrorMessage });
    }

    // 🧩 SEGMENTACIÓN: agrupamos por cercanía y descartamos lo aislado
    const segmentation = clusterAndFilterText(data, imageWidth, imageHeight);

    let rawText = segmentation.text;

    // Si por algún motivo no vino info de posiciones (overlay vacío),
    // usamos el texto plano de siempre como respaldo
    if (!rawText) {
      console.warn("⚠️ Sin datos de posición, usando texto plano como respaldo");
      rawText = data.ParsedResults?.map((r) => r.ParsedText).join("\n") || "";
    } else if (segmentation.filtered) {
      console.log(
        `🧩 Segmentación: se descartaron ${segmentation.discardedLines} línea(s) aislada(s) de ${segmentation.totalGroups} grupo(s) detectado(s)`
      );
    }

    console.log("📝 Texto crudo recibido:", rawText.length, "caracteres");

    const validation = validateAndCleanText(rawText);

    if (!validation.valid) {
      console.warn("⚠️", validation.reason);
      console.log("🐛 Debug info:", validation.debug);
      return res.status(400).json({
        error: validation.reason,
        suggestion: validation.suggestion,
        debug: validation.debug,
        rawText: validation.text,
      });
    }

    console.log(" Texto válido y limpio:", validation.stats);
    console.log(" Preview:", validation.text.slice(0, 150) + "...");

    return res.json({
      text: validation.text,
      stats: validation.stats,
      imageSize: finalSizeKB.toFixed(0) + " KB",
      segmentation: {
        filtered: segmentation.filtered,
        discardedLines: segmentation.discardedLines || 0,
      },
      processed: true,
    });
  } catch (err) {
    console.error("❌ Error en OCR upload:", err.message);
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