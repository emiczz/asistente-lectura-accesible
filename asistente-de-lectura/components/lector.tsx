import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Speech from 'expo-speech';
import React, { useRef, useState } from 'react';
import { 
  ActivityIndicator, 
  Alert, 
  Image, 
  Text, 
  TouchableOpacity, 
  View,
  Vibration 
} from 'react-native';
import styles from './lectorStyles';

// 🔧 CONFIGURACIÓN DEL BACKEND
const BACKEND_URL = 'https://asistente-backend-qfhg.onrender.com';

type Screen = 'initial' | 'camera' | 'processing' | 'audio';

export default function Lector() {
  const [permission, requestPermission] = useCameraPermissions();
  const [currentScreen, setCurrentScreen] = useState<Screen>('initial');
  const [photo, setPhoto] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState<string>('');
  const cameraRef = useRef<CameraView>(null);

  const takePicture = async () => {
    if (!cameraRef.current) return;

    try {
      const picture = await cameraRef.current.takePictureAsync({
        quality: 0.3,
        base64: false,
      });
      
      console.log('📸 Foto tomada:', picture.uri);
      Vibration.vibrate(100);
      
      setPhoto(picture.uri);
      setCurrentScreen('processing');
      await processImageOCR(picture.uri);
      
    } catch (error) {
      console.error('❌ Error al tomar foto:', error);
      Alert.alert('Error', 'No se pudo tomar la foto');
      setCurrentScreen('initial');
    }
  };

  const processImageOCR = async (imageUri: string) => {
    try {
      console.log('🔍 Procesando OCR...');
      
      const formData = new FormData();
      const filename = imageUri.split('/').pop() || 'photo.jpg';
      const match = /\.(\w+)$/.exec(filename);
      const type = match ? `image/${match[1]}` : 'image/jpeg';

      formData.append('file', {
        uri: imageUri,
        name: filename,
        type: type,
      } as any);

      console.log('📤 Enviando imagen al backend...');

      const response = await fetch(`${BACKEND_URL}/ocr-upload`, {
        method: 'POST',
        body: formData,
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      console.log('📥 Respuesta recibida:', response.status, response.statusText);

      const contentType = response.headers.get('content-type');
      console.log('📋 Content-Type:', contentType);
      
      if (!contentType || !contentType.includes('application/json')) {
        const text = await response.text();
        console.error('❌ Respuesta no es JSON:', text.substring(0, 200));
        throw new Error('El servidor no devolvió JSON válido. Puede estar hibernado o hay un error.');
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Error en el servidor');
      }

      const text = data.text || '';
      
      if (!text || text.trim().length === 0) {
        throw new Error('No se detectó texto en la imagen. Intenta con mejor iluminación.');
      }

      console.log('✅ Texto extraído:', text.substring(0, 100) + '...');
      
      setExtractedText(text);
      setError('');
      setCurrentScreen('audio');
      
      setTimeout(() => playAudio(text), 500);
      
    } catch (error: any) {
      console.error('❌ Error en OCR:', error);
      setError(error.message || 'Error al procesar la imagen');
      
      Alert.alert(
        'Error al procesar',
        error.message || 'No se pudo extraer el texto de la imagen',
        [
          { text: 'Reintentar', onPress: () => setCurrentScreen('initial') },
          { text: 'Cancelar', style: 'cancel' }
        ]
      );
      
      setCurrentScreen('initial');
    }
  };

  const playAudio = async (textToSpeak?: string) => {
    const text = textToSpeak || extractedText;
    
    if (!text) {
      Alert.alert('Error', 'No hay texto para reproducir');
      return;
    }

    try {
      setIsPlaying(true);
      
      await Speech.speak(text, {
        language: 'es-ES',
        pitch: 1.0,
        rate: 0.85,
        onDone: () => {
          console.log('✅ Audio finalizado');
          setIsPlaying(false);
        },
        onError: (error) => {
          console.error('❌ Error en audio:', error);
          setIsPlaying(false);
          Alert.alert('Error', 'No se pudo reproducir el audio');
        },
      });
    } catch (error) {
      console.error('❌ Error al reproducir:', error);
      setIsPlaying(false);
    }
  };

  const stopAudio = () => {
    Speech.stop();
    setIsPlaying(false);
  };

  const restartAudio = () => {
    stopAudio();
    setTimeout(() => playAudio(), 300);
  };

  const resetToInitial = () => {
    stopAudio();
    setPhoto(null);
    setExtractedText('');
    setError('');
    setCurrentScreen('initial');
  };

  if (!permission) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#fff" />
        <Text style={styles.loading}>Cargando permisos...</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.permissionContainer}>
        <Text style={styles.permissionText}>
          Esta aplicación necesita acceso a la cámara para funcionar
        </Text>
        <TouchableOpacity style={styles.permissionButton} onPress={requestPermission}>
          <Text style={styles.permissionButtonText}>Conceder permiso</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (currentScreen === 'initial') {
    return (
      <View style={styles.container}>
        <View style={styles.gradientBackground}>
          <TouchableOpacity 
            onPress={() => setCurrentScreen('camera')} 
            style={styles.cameraIconContainer}
            accessible={true}
            accessibilityLabel="Botón para tomar foto"
            accessibilityHint="Toca para abrir la cámara y fotografiar texto"
          >
            <View style={styles.cameraIconCircle}>
              <Text style={styles.cameraIcon}>📷</Text>
            </View>
          </TouchableOpacity>
          
          <Text style={styles.instructionText}>
            Toca el botón para fotografiar el texto que quieres escuchar
          </Text>
        </View>
      </View>
    );
  }

  if (currentScreen === 'camera') {
    return (
      <View style={styles.container}>
        <CameraView style={styles.camera} facing="back" ref={cameraRef}>
          <View style={styles.cameraOverlay}>
            <View style={styles.frameGuide} />
            <Text style={styles.cameraInstruction}>
              Enfoca el texto que quieres leer
            </Text>
            <TouchableOpacity 
              style={styles.captureButton} 
              onPress={takePicture}
              accessible={true}
              accessibilityLabel="Capturar imagen"
            >
              <View style={styles.captureButtonInner} />
            </TouchableOpacity>
          </View>
        </CameraView>
      </View>
    );
  }

  if (currentScreen === 'processing') {
    return (
      <View style={styles.container}>
        <View style={styles.gradientBackground}>
          <View style={styles.processingContainer}>
            <Text style={styles.processingText}>Procesando imagen...</Text>
            {photo && (
              <Image source={{ uri: photo }} style={styles.processingImage} />
            )}
            <ActivityIndicator size="large" color="#4A90E2" style={styles.processingSpinner} />
            <Text style={styles.processingSubtext}>Extrayendo texto...</Text>
          </View>
        </View>
      </View>
    );
  }

  if (currentScreen === 'audio') {
    return (
      <View style={styles.container}>
        <View style={styles.gradientBackground}>
          <View style={styles.audioContainer}>
            <TouchableOpacity 
              style={styles.audioIconContainer}
              onPress={isPlaying ? stopAudio : () => playAudio()}
              accessible={true}
              accessibilityLabel={isPlaying ? "Pausar audio" : "Reproducir audio"}
            >
              <View style={styles.audioIconCircle}>
                <Text style={styles.audioIcon}>{isPlaying ? '⏸' : '▶️'}</Text>
              </View>
            </TouchableOpacity>

            <Text style={styles.audioStatus}>
              {isPlaying ? 'Reproduciendo...' : 'Toca para escuchar'}
            </Text>

            {isPlaying && (
              <View style={styles.waveformContainer}>
                <Text style={styles.waveform}>| | | | | | | | |</Text>
              </View>
            )}

            <View style={styles.controlsContainer}>
              <TouchableOpacity 
                style={styles.controlButton}
                onPress={restartAudio}
                accessible={true}
                accessibilityLabel="Reiniciar audio"
              >
                <Text style={styles.controlIcon}>🔄</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={styles.controlButton}
                onPress={resetToInitial}
                accessible={true}
                accessibilityLabel="Tomar otra foto"
              >
                <Text style={styles.controlIcon}>📷</Text>
              </TouchableOpacity>
            </View>

            {extractedText && (
              <View style={styles.textPreviewContainer}>
                <Text style={styles.textPreviewLabel}>Texto detectado:</Text>
                <Text style={styles.textPreview} numberOfLines={4}>
                  {extractedText}
                </Text>
              </View>
            )}
          </View>
        </View>
      </View>
    );
  }

  return null;
}