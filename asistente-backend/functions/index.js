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
    const endsInConsonant = /[bcdfghjklmnpqrstvwxyz]$/i.test(word);
    const isVeryShort = word.length < 4;
    const isNotCommonWord = !/^(el|la|de|un|en|es|si|no|ya|yo|tu|su|se|me|te|le|lo|mi|ti|al|del|por|con|sin|\d+)$/i.test(word);
    return endsInConsonant && isVeryShort && isNotCommonWord;
  });
  
  const fragmentRatio = totalWords > 0 ? fragmentedWords.length / totalWords : 0;
  
  // 🔍 Detectar líneas muy cortas sospechosas
  const veryShortLines = lines.filter(line => {
    const trimmed = line.trim();
    return trimmed.length <= 3 && 
           !/^(el|la|de|un|en|es|si|no|ya|yo|tu|su|se|me|te|le|lo|mi|ti|al|del|por|con|sin|hay|fue|dio|van|ven|ver|\d+)$/i.test(trimmed);
  });
  
  const shortLineRatio = lines.length > 0 ? veryShortLines.length / lines.length : 0;
  
  const avgCharsPerWord = totalWords > 0 ? totalChars / totalWords : 0;
  
  // 🚨 CRITERIOS DE FRAGMENTACIÓN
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
      "Procesamiento optimizado con Sharp",
      "Validación de texto fragmentado",
      "Tamaño optimizado (<1MB)"
    ]
  });
});

/**
 * OCR desde archivo subido - OPTIMIZADO PARA TAMAÑO
 */
app.post("/ocr-upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No se envió ningún archivo" });
    }

    console.log("📸 Archivo recibido:", req.file.originalname, req.file.size, "bytes");

    // 🔧 PROCESAMIENTO OPTIMIZADO - Balance entre calidad y tamaño
    console.log("🔧 Procesando imagen (optimizado para tamaño)...");
    
    let processedBuffer;
    let currentQuality = 85;
    let maxIterations = 3;
    
    // Procesar y ajustar calidad si es necesario
    for (let i = 0; i < maxIterations; i++) {
      processedBuffer = await sharp(req.file.buffer)
        .trim({ threshold: 10 })       // Recortar bordes vacíos (menos agresivo)
        .greyscale()                   // Escala de grises (reduce tamaño ~60%)
        .normalize()                   // Normalizar contraste
        .sharpen({ sigma: 1.0 })       // Nitidez moderada
        .resize(1800, 1800, {          // Máximo 1800px (balance calidad/tamaño)
          fit: 'inside',
          withoutEnlargement: true
        })
        .jpeg({ 
          quality: currentQuality,     // Calidad ajustable
          mozjpeg: true                // Usar mozjpeg para mejor compresión
        })
        .toBuffer();
      
      const sizeKB = processedBuffer.length / 1024;
      console.log(`   Intento ${i + 1}: ${sizeKB.toFixed(0)} KB (calidad: ${currentQuality})`);
      
      // Si es menor a 900KB, está bien (margen de seguridad)
      if (sizeKB < 900) {
        break;
      }
      
      // Reducir calidad para siguiente intento
      currentQuality -= 10;
    }

    const finalSizeKB = processedBuffer.length / 1024;
    console.log("✅ Imagen procesada:", finalSizeKB.toFixed(0), "KB");

    // Si aún es muy grande, reducir resolución más agresivamente
    if (finalSizeKB > 950) {
      console.warn("⚠️ Imagen aún grande, reduciendo resolución...");
      processedBuffer = await sharp(processedBuffer)
        .resize(1200, 1200, { fit: 'inside' })
        .jpeg({ quality: 75, mozjpeg: true })
        .toBuffer();
      
      console.log("✅ Imagen re-procesada:", (processedBuffer.length / 1024).toFixed(0), "KB");
    }

    // Preparar FormData con imagen optimizada
    const form = new FormData();
    form.append("file", processedBuffer, "image.jpg");
    form.append("language", "spa");              
    form.append("OCREngine", "2");               
    form.append("isOverlayRequired", "false");   
    form.append("detectOrientation", "true");    
    form.append("isTable", "true");              
    form.append("scale", "true");                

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

    const rawText = data.ParsedResults?.map(r => r.ParsedText).join("\n") || "";
    
    console.log("📝 Texto crudo recibido:", rawText.length, "caracteres");
    
    // 🔍 VALIDAR Y LIMPIAR TEXTO
    const validation = validateAndCleanText(rawText);
    
    if (!validation.valid) {
      console.warn("⚠️", validation.reason);
      console.log("🐛 Debug info:", validation.debug);
      return res.status(400).json({ 
        error: validation.reason,
        suggestion: validation.suggestion,
        debug: validation.debug,
        rawText: validation.text
      });
    }

    console.log("✅ Texto válido y limpio:", validation.stats);
    console.log("📝 Preview:", validation.text.slice(0, 150) + "...");
    
    return res.json({ 
      text: validation.text,
      stats: validation.stats,
      imageSize: finalSizeKB.toFixed(0) + " KB",
      processed: true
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
  console.log(`   • Smart image optimization (<1MB)`);
  console.log(`   • Auto-trim borders`);
  console.log(`   • Text fragmentation detection`);
});
```

---

## ✅ Optimizaciones implementadas:

### **1. Sistema adaptivo de calidad**
- Empieza con calidad 85
- Si excede 900KB, reduce calidad automáticamente
- Máximo 3 intentos

### **2. Resolución balanceada**
- Máximo 1800px (antes era 2400px)
- Si aún es grande, reduce a 1200px

### **3. Compresión mejorada**
- `mozjpeg: true` → Mejor algoritmo de compresión
- `greyscale()` → Reduce tamaño ~60%

### **4. Trim menos agresivo**
- `threshold: 10` (antes 15) → No elimina tanto

---

## 📊 Resultados esperados:

**Antes:**
- Foto: 350 KB → Procesada: **1.2 MB** ❌ (excede límite)

**Ahora:**
- Foto: 350 KB → Procesada: **650-850 KB** ✅ (bajo límite)

---

## 🧪 Los logs mostrarán:
```
📸 Archivo recibido: foto.jpg 234567 bytes
🔧 Procesando imagen (optimizado para tamaño)...
   Intento 1: 820 KB (calidad: 85)
✅ Imagen procesada: 820 KB
📤 Enviando a OCR Space con Engine 2...
✅ Texto válido y limpio: { words: 42, chars: 245, ... }