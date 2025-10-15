import React, { useRef, useState, useEffect } from "react";
import { View, TouchableOpacity, StyleSheet, ActivityIndicator } from "react-native";
import { Camera } from "expo-camera";
import * as Speech from "expo-speech";
import * as Haptics from "expo-haptics";

const API_URL = "https://us-central1-app-practica-profesionalizante.cloudfunctions.net/api/ocr-upload";


// 🔸 reemplazá con la URL real de tu función Firebase

export default function Lector() {
  const cameraRef = useRef<Camera | null>(null);
  const [permission, requestPermission] = Camera.useCameraPermissions();
  const [loading, setLoading] = useState(false);
  const [lastText, setLastText] = useState("");

  useEffect(() => {
    if (!permission) {
      requestPermission();
    } else if (!permission.granted) {
      Speech.speak("Necesito permiso para usar la cámara", { language: "es-ES" });
    } else {
      Speech.speak("Toca la pantalla para tomar una foto y leer el texto", { language: "es-ES" });
    }
  }, [permission]);

  const speakText = (text: string) => {
    const chunkSize = 2800;
    for (let i = 0; i < text.length; i += chunkSize) {
      Speech.speak(text.slice(i, i + chunkSize), { language: "es-ES" });
    }
  };

const takePicture = async () => {
  if (loading || !cameraRef.current) return;

  setLoading(true);
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    const photo = await cameraRef.current.takePictureAsync({ quality: 0.6 });

    console.log("📸 Foto tomada:", photo.uri);

    const formData = new FormData();
    formData.append("file", {
      uri: photo.uri,
      type: "image/jpeg",
      name: "foto.jpg",
    });

    Speech.speak("Procesando imagen", { language: "es-ES" });
    console.log("🚀 Enviando imagen al servidor...");

    const resp = await fetch(API_URL, {
      method: "POST",
      body: formData,
    });

    console.log("Respuesta recibida:", resp.status);
    const data = await resp.json();
    console.log("Resultado OCR:", data);

    if (data.text) {
      setLastText(data.text);
      Speech.speak("Texto detectado. Leyendo...", { language: "es-ES" });
      speakText(data.text);
    } else {
      Speech.speak("No se detectó texto.", { language: "es-ES" });
    }
  } catch (err) {
    console.error("Error al procesar la imagen:", err);
    Speech.speak("Error al procesar la imagen.", { language: "es-ES" });
  } finally {
    setLoading(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }
};



  return (
    <View style={styles.container}>
      <Camera ref={cameraRef} style={styles.camera} />
      <TouchableOpacity style={styles.button} onPress={takePicture} />
      {loading && (
        <View style={styles.loader}>
          <ActivityIndicator size="large" color="#fff" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "black" },
  camera: { flex: 1 },
  button: {
    position: "absolute",
    bottom: 40,
    alignSelf: "center",
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  loader: {
    position: "absolute",
    top: "45%",
    alignSelf: "center",
  },
});
