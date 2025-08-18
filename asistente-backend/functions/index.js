const { onRequest } = require("firebase-functions/v2/https");
const express = require("express");
const cors = require("cors");

const vision = require("@google-cloud/vision");
const textToSpeech = require("@google-cloud/text-to-speech");

// Inicializar clientes de Google
const visionClient = new vision.ImageAnnotatorClient();
const ttsClient = new textToSpeech.TextToSpeechClient();

const app = express();
app.use(cors({ origin: true }));
app.use(express.json({ limit: "10mb" }));

// Endpoint POST /process
app.post("/process", async (req, res) => {
  try {
    const { imageBase64 } = req.body;
    if (!imageBase64) {
      return res.status(400).send({ error: "Falta la imagen en base64" });
    }

    // 1. OCR con Vision
    const [result] = await visionClient.textDetection({
      image: { content: imageBase64 },
    });
    const detections = result.textAnnotations;
    const text = detections.length > 0 ? detections[0].description : "";

    // 2. Texto a voz
    const [audioResponse] = await ttsClient.synthesizeSpeech({
      input: { text },
      voice: { languageCode: "es-AR", ssmlGender: "FEMALE" },
      audioConfig: { audioEncoding: "MP3" },
    });

    const audioBase64 = audioResponse.audioContent.toString("base64");

    res.send({ text, audioBase64 });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Error procesando la imagen" });
  }
});

// Exportar todo en un solo endpoint
exports.api = onRequest(app);


