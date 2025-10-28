import React, { useState, useEffect } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Image } from "react-native";
import * as Speech from "expo-speech";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

interface ResultadoLecturaProps {
  text: string;
  photoUri: string | null;
  onBack: () => void;
}

export default function ResultadoLectura({ text, photoUri, onBack }: ResultadoLecturaProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasPlayed, setHasPlayed] = useState(false);

  useEffect(() => {
    // Reproducir automáticamente cuando se carga la pantalla
    if (text && !hasPlayed) {
      playAudio();
      setHasPlayed(true);
    }
  }, [text]);

  const speakText = (textToSpeak: string) => {
    const chunkSize = 2800;
    for (let i = 0; i < textToSpeak.length; i += chunkSize) {
      Speech.speak(textToSpeak.slice(i, i + chunkSize), { language: "es-ES" });
    }
  };

  const playAudio = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (text) {
      setIsPlaying(true);
      Speech.speak("Reproduciendo texto", { language: "es-ES" });
      setTimeout(() => {
        speakText(text);
      }, 1000);
    }
  };

  const stopAudio = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Speech.stop();
    setIsPlaying(false);
    Speech.speak("Audio detenido", { language: "es-ES" });
  };

  const handleBack = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Speech.stop();
    Speech.speak("Volviendo a la cámara", { language: "es-ES" });
    setTimeout(onBack, 800);
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={handleBack}>
          <Ionicons name="camera" size={28} color="white" />
          <Text style={styles.backButtonText}>Nueva foto</Text>
        </TouchableOpacity>
      </View>

      {/* Preview de la foto */}
      {photoUri && (
        <View style={styles.photoContainer}>
          <Image source={{ uri: photoUri }} style={styles.photo} />
        </View>
      )}

      {/* Texto detectado */}
      <ScrollView style={styles.textContainer}>
        {text ? (
          <>
            <Text style={styles.title}>📝 Texto detectado:</Text>
            <Text style={styles.text}>{text}</Text>
          </>
        ) : (
          <View style={styles.noTextContainer}>
            <Ionicons name="alert-circle-outline" size={60} color="rgba(255,255,255,0.5)" />
            <Text style={styles.noTextTitle}>No se detectó texto</Text>
            <Text style={styles.noText}>
              Intenta tomar otra foto con mejor iluminación o texto más claro
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Controles de audio */}
      {text && (
        <View style={styles.controls}>
          <TouchableOpacity 
            style={[styles.controlButton, isPlaying && styles.stopButton]} 
            onPress={isPlaying ? stopAudio : playAudio}
          >
            <Ionicons 
              name={isPlaying ? "stop" : "play"} 
              size={40} 
              color="white" 
            />
            <Text style={styles.controlText}>
              {isPlaying ? "Detener" : "Reproducir"}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Mensaje de estado */}
      <View style={styles.statusBar}>
        <View style={styles.statusIndicator}>
          <View style={[styles.statusDot, { backgroundColor: text ? "#4CAF50" : "#FF9800" }]} />
          <Text style={styles.statusText}>
            {text ? "✓ Texto procesado correctamente" : "⚠ Sin texto detectado"}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#1a1a1a",
  },
  header: {
    paddingTop: 50,
    paddingBottom: 15,
    paddingHorizontal: 20,
    backgroundColor: "#2a2a2a",
  },
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(76, 175, 255, 0.2)",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 25,
    alignSelf: "flex-start",
  },
  backButtonText: {
    color: "white",
    fontSize: 16,
    fontWeight: "600",
    marginLeft: 8,
  },
  photoContainer: {
    height: 200,
    backgroundColor: "#000",
    justifyContent: "center",
    alignItems: "center",
  },
  photo: {
    width: "100%",
    height: "100%",
    resizeMode: "contain",
  },
  textContainer: {
    flex: 1,
    padding: 20,
  },
  title: {
    color: "#4CAF50",
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 15,
  },
  text: {
    color: "white",
    fontSize: 16,
    lineHeight: 26,
    letterSpacing: 0.5,
  },
  noTextContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 40,
  },
  noTextTitle: {
    color: "white",
    fontSize: 22,
    fontWeight: "700",
    marginTop: 20,
    marginBottom: 10,
  },
  noText: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 16,
    textAlign: "center",
    lineHeight: 24,
  },
  controls: {
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.1)",
  },
  controlButton: {
    backgroundColor: "#4CAF50",
    borderRadius: 50,
    paddingVertical: 20,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    shadowColor: "#4CAF50",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  stopButton: {
    backgroundColor: "#f44336",
    shadowColor: "#f44336",
  },
  controlText: {
    color: "white",
    fontSize: 18,
    fontWeight: "700",
    marginLeft: 12,
  },
  statusBar: {
    backgroundColor: "#2a2a2a",
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  statusIndicator: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  statusText: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 14,
    fontWeight: "500",
  },
});