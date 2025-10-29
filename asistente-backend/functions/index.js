const express = require("express");
const axios = require("axios");
const FormData = require("form-data");
const multer = require("multer");
const cors = require("cors");
const sharp = require("sharp");
require("dotenv").config();

const app = express();

// Habilitá CORS para permitir requests desde React Native
app.use(cors());

// Evita conflicto entre body parser y multer
app.use((req, res, next) => {
  const type = req.headers["content-type"] || "";
  if (type.startsWith("multipart/form-data")) {
    next();
  } else {
    express.json()(req, res, next);
  }
});

// Configuración de multer en memoria
const upload = multer({ storage: multer.memoryStorage() });

/**
 * 🔍 FUNCIÓN: Validar y limpiar texto fragmentado
 */
function validateAndCleanText(text) {
  if (!text || text.trim().length === 0) {
    return {
      valid: false,
      text: "",
      reason: "No se detectó texto"
    };
  }

  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  
  // Análisis del texto
  const totalChars = text.trim().length;
  const words = text.trim().split(/\s+/);
  const totalWords = words.length;
  
  // 🔍 Detectar palabras fragmentadas (terminan en consonante sin vocal)
  const fragmentedWords = words.filter(word => {
    // Palabra termina en consonante sin vocal y es muy corta (probable corte)
    const endsInConsonant = /[bcdfghjklmnpqrstvwxyz]$/i.test(word);
    const isVeryShort = word.length < 4;
    const isNotCommonWord = !/^(el|la|de|un|en|es|si|no|ya|yo|tu|su|se|me|te|le|lo|mi|ti|al|del|por|con|sin|\d+)$/i.test(word);
    return endsInConsonant && isVeryShort && isNotCommonWord;
  });
  
  const fragmentRatio = totalWords > 0 ? fragmentedWords.length / totalWords : 0;
  
  // 🔍 Detectar líneas muy cortas sospechosas
  const veryShortLines = lines.filter(line => {
    const trimmed = line.trim();
    // Línea muy corta que NO es palabra común ni número
    return trimmed.length <= 3 && 
           !/^(el|la|de|un|en|es|si|no|ya|yo|tu|su|se|me|te|le|lo|mi|ti|al|del|por|con|sin|hay|fue|dio|van|ven|ver|\d+)$/i.test(trimmed);
  });
  
  const shortLineRatio = lines.length > 0 ? veryShortLines.length / lines.length : 0;
  
  const avgCharsPerWord = totalWords > 0 ? totalChars / totalWords : 0;
  
  // 🚨 CRITERIOS DE FRAGMENTACIÓN:
  // 1. Más del 40% de las palabras parecen fragmentadas
  // 2. Más del 50% de las líneas son sospechosamente cortas
  // 3. Promedio de caracteres por palabra muy bajo (<3)
  
  if (fragmentRatio > 0.4 || shortLineRatio > 0.5 || (avgCharsPerWord < 3 && totalWords > 3)) {
    return {
      valid: false,
      text: text,
      reason: "El texto parece estar fragmentado o cortado",
      suggestion: "Intenta capturar menos área o acércate más al texto para que todo quede dentro del marco",
      debug: {
        fragmentedWords: fragmentedWords.length,
        fragmentRatio: Math.round(fragmentRatio * 100) + '%',
        shortLines: veryShortLines.length,
        shortLineRatio: Math.round(shortLineRatio * 100) + '%',
        avgCharsPerWord: avgCharsPerWord.toFixed(1),
        totalWords: totalWords
      }
    };
  }
  
  // ✅ Texto parece válido, hacer limpieza suave
  let cleaned = text;
  
  // Unir palabras cortadas con guión
  cleaned = cleaned.replace(/([a-záéíóúñ])-\n([a-záéíóúñ])/gi, '$1$2');
  
  // Eliminar espacios excesivos
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n');
  cleaned = cleaned.replace(/  +/g, ' ');
  
  return {
    valid: true,
    text: cleaned.trim(),
    stats: {
      words: totalWords,
      chars: totalChars,
      lines: lines.length,
      avgCharsPerWord: avgCharsPerWord.toFixed(1)
    }
  };
}

/**
 * Ruta principal de prueba
 */
app.get("/", (req, res) => {
  res.json({ 
    message: "✅ API de OCR funcionando correctamente",
    endpoints: ["/ocr-upload (POST)"],
    features: [
      "OCR Engine 2", 
      "Procesamiento de imagen con Sharp",
      "Validación de texto fragmentado",
      "Recorte automático de bordes"
    ]
  });
});

/**
 * OCR desde archivo subido (foto desde móvil) - MEJORADO CON VALIDACIÓN
 */
app.post("/ocr-upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No se envió ningún archivo" });
    }

    console.log("📸 Archivo recibido:", req.file.originalname, req.file.size, "bytes");

    // 🔧 PROCESAMIENTO DE IMAGEN para mejorar OCR
    console.log("🔧 Procesando imagen para mejorar OCR...");
    
    const processedBuffer = await sharp(req.file.buffer)
      .trim({ threshold: 15 })         // 🔧 Recortar bordes vacíos automáticamente (Solución 2)
      .greyscale()                     // Convertir a escala de grises (mejora contraste)
      .normalize()                     // Normalizar contraste automáticamente
      .sharpen({ sigma: 1.5 })         // Aumentar nitidez del texto
      .resize(2400, null, {            // Resolución más alta para mejor OCR
        fit: 'inside',
        withoutEnlargement: true       // No agrandar si ya es pequeña
      })
      .jpeg({ quality: 95 })           // Comprimir manteniendo alta calidad
      .toBuffer();

    console.log("✅ Imagen procesada:", processedBuffer.length, "bytes");

    // Preparar FormData con imagen mejorada
    const form = new FormData();
    form.append("file", processedBuffer, "image.jpg");
    form.append("language", "spa");              // Español
    form.append("OCREngine", "2");               // 🚀 Motor 2 (mejor para español)
    form.append("isOverlayRequired", "false");   // No necesitamos overlay
    form.append("detectOrientation", "true");    // Detectar orientación automáticamente
    form.append("isTable", "true");              // 🔧 Detecta estructura de texto
    form.append("scale", "true");                // Escalar imagen para mejor detección

    // Usá tu API key o la pública de prueba
    const apiKey = process.env.OCR_SPACE_API_KEY || "K87899142388957";

    console.log("📤 Enviando a OCR Space con Engine 2...");

    const resp = await axios.post("https://api.ocr.space/parse/image", form, {
      headers: {
        apikey: apiKey,
        ...form.getHeaders(),
      },
      maxBodyLength: Infinity,
      timeout: 30000, // Timeout de 30 segundos
    });

    const data = resp.data;
    
    if (data.IsErroredOnProcessing) {
      console.error("⚠️ OCR error:", data.ErrorMessage);
      return res.status(500).json({ error: data.ErrorMessage });
    }

    const rawText = data.ParsedResults?.map(r => r.ParsedText).join("\n") || "";
    
    console.log("📝 Texto crudo recibido:", rawText.length, "caracteres");
    
    // 🔍 VALIDAR Y LIMPIAR TEXTO (Solución 1)
    const validation = validateAndCleanText(rawText);
    
    if (!validation.valid) {
      console.warn("⚠️", validation.reason);
      console.log("🐛 Debug info:", validation.debug);
      return res.status(400).json({ 
        error: validation.reason,
        suggestion: validation.suggestion,
        debug: validation.debug,
        rawText: validation.text // Enviar texto crudo para debugging
      });
    }

    console.log("✅ Texto válido y limpio:", validation.stats);
    console.log("📝 Preview:", validation.text.slice(0, 150) + "...");
    
    return res.json({ 
      text: validation.text,
      stats: validation.stats,
      processed: true // Indica que se usó procesamiento mejorado
    });
    
  } catch (err) {
    console.error("❌ Error en OCR upload:", err.message);
    return res.status(500).json({ 
      error: "Error al procesar la imagen", 
      details: err.message 
    });
  }
});

// Puerto para desarrollo local y Render
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`🚀 Servidor corriendo en puerto ${PORT}`);
  console.log(`📍 URL local: http://localhost:${PORT}`);
  console.log(`🔧 Features:`);
  console.log(`   • OCR Engine 2`);
  console.log(`   • Sharp image processing`);
  console.log(`   • Auto-trim borders`);
  console.log(`   • Text fragmentation detection`);
});