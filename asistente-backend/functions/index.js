const functions = require("firebase-functions");
const express = require("express");
const axios = require("axios");
const FormData = require("form-data");
const multer = require("multer"); 
require("dotenv").config();

const app = express();
app.use(express.json());

// Configuración de multer en memoria
const upload = multer({ storage: multer.memoryStorage() });

/**
 * OCR desde URL pública
 * Ejemplo Body JSON:
 * { "imageUrl": "https://upload.wikimedia.org/wikipedia/commons/4/4f/Example_text.png" }
 */
app.post("/ocr", async (req, res) => {
  try {
    const { imageUrl } = req.body;
    if (!imageUrl) {
      return res.status(400).json({ error: "Falta el campo imageUrl" });
    }

    const form = new FormData();
    form.append("url", imageUrl);
    form.append("language", "spa");

    const resp = await axios.post("https://api.ocr.space/parse/image", form, {
      headers: {
        apikey: process.env.OCR_SPACE_API_KEY,
        ...form.getHeaders(),
      },
    });

    const data = resp.data;
    if (data.IsErroredOnProcessing) {
      return res.status(500).json({ error: data.ErrorMessage });
    }

    const text = data.ParsedResults?.map(r => r.ParsedText).join("\n");
    return res.json({ text });
  } catch (err) {
    console.error(err.message);
    return res.status(500).json({ error: "OCR request failed" });
  }
});

/**
 * OCR desde archivo subido (foto desde PC o celular)
 * Se envía con Body → form-data → key: file (tipo File)
 */
app.post("/ocr-upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No se envió ningún archivo" });
    }

    const form = new FormData();
    form.append("file", req.file.buffer, req.file.originalname);
    form.append("language", "spa");

    const resp = await axios.post("https://api.ocr.space/parse/image", form, {
      headers: {
        apikey: process.env.OCR_SPACE_API_KEY,
        ...form.getHeaders(),
      },
    });

    const data = resp.data;
    if (data.IsErroredOnProcessing) {
      return res.status(500).json({ error: data.ErrorMessage });
    }

    const text = data.ParsedResults?.map(r => r.ParsedText).join("\n");
    return res.json({ text });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "OCR upload failed" });
  }
});

// Exportar como función de Firebase
exports.api = functions.https.onRequest(app);


