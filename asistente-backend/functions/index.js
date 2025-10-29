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
 * Ruta principal de prueba
 */
app.get("/", (req, res) => {
  res.json({ 
    message: "✅ API de OCR funcionando correctamente",
    endpoints: ["/ocr-upload (POST)"],
    features: ["OCR Engine 2", "Procesamiento de imagen con Sharp"]
  });
});

/**
 * OCR desde archivo subido (foto desde móvil) - MEJORADO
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
      .greyscale()                     // Convertir a escala de grises (mejora contraste)
      .normalize()                     // Normalizar contraste automáticamente
      .sharpen()                       // Aumentar nitidez del texto
      .resize(2000, null, {            // Redimensionar a máx 2000px de ancho
        fit: 'inside',
        withoutEnlargement: true       // No agrandar si ya es pequeña
      })
      .jpeg({ quality: 92 })           // Comprimir manteniendo buena calidad
      .toBuffer();

    console.log("✅ Imagen procesada:", processedBuffer.length, "bytes");

    // Preparar FormData con imagen mejorada
    const form = new FormData();
    form.append("file", processedBuffer, "image.jpg");
    form.append("language", "spa");              // Español
    form.append("OCREngine", "2");               // 🚀 Motor 2 (mejor para español)
    form.append("isOverlayRequired", "false");   // No necesitamos overlay
    form.append("detectOrientation", "true");    // Detectar orientación automáticamente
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

    const text = data.ParsedResults?.map(r => r.ParsedText).join("\n") || "";
    
    if (!text || text.trim().length === 0) {
      console.warn("⚠️ No se detectó texto en la imagen");
      return res.status(400).json({ 
        error: "No se detectó texto en la imagen",
        suggestion: "Intenta con mejor iluminación o texto más claro"
      });
    }

    console.log("✅ Texto detectado:", text.length, "caracteres");
    console.log("📝 Preview:", text.slice(0, 100) + "...");
    
    return res.json({ 
      text,
      length: text.length,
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
  console.log(`🔧 Features: OCR Engine 2 + Sharp image processing`);
});