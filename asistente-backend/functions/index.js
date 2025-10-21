const express = require("express");
const axios = require("axios");
const FormData = require("form-data");
const multer = require("multer");
const cors = require("cors");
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
    endpoints: ["/ocr-upload (POST)"]
  });
});

/**
 * OCR desde archivo subido (foto desde móvil)
 */
app.post("/ocr-upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No se envió ningún archivo" });
    }

    console.log("📸 Archivo recibido:", req.file.originalname, req.file.size, "bytes");

    const form = new FormData();
    form.append("file", req.file.buffer, req.file.originalname);
    form.append("language", "spa");

    // Usá tu API key o la pública de prueba
    const apiKey = process.env.OCR_SPACE_API_KEY || "K87899142388957";

    const resp = await axios.post("https://api.ocr.space/parse/image", form, {
      headers: {
        apikey: apiKey,
        ...form.getHeaders(),
      },
      maxBodyLength: Infinity,
    });

    const data = resp.data;
    
    if (data.IsErroredOnProcessing) {
      console.error("⚠️ OCR error:", data.ErrorMessage);
      return res.status(500).json({ error: data.ErrorMessage });
    }

    const text = data.ParsedResults?.map(r => r.ParsedText).join("\n") || "";
    console.log("✅ Texto detectado:", text.slice(0, 100) + "...");
    
    return res.json({ text });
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
});