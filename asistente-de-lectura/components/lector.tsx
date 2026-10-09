import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Speech from 'expo-speech';
import React, { useRef, useState, useEffect } from 'react';
import { 
  ActivityIndicator, 
  Alert, 
  Image, 
  Text, 
  TouchableOpacity, 
  View,
  Vibration 
} from 'react-native';
import { LightSensor } from 'expo-sensors';
import styles from './lectorStyles';

// 🔧 CONFIGURACIÓN DEL BACKEND
const BACKEND_URL = 'https://asistente-backend-qfhg.onrender.com';

type Screen = 'initial' | 'camera' | 'processing' | 'audio';

// 📋 Pasos de guía para usuario ciego
const GUIDANCE_STEPS = [
  {
    message: "Coloca el texto que quieres leer sobre una mesa o superficie plana",
    duration: 4000
  },
  {
    message: "Sostén el celular con la cámara apuntando hacia abajo, sobre el texto",
    duration: 4000
  },
  {
    message: "Mantén el celular a la distancia de tu mano extendida",
    duration: 3500
  },
  {
    message: "Detectando iluminación",
    duration: 2000
  },
  {
    message: "Todo listo. Toca la pantalla dos veces para capturar la foto",
    duration: 3000
  }
];
const DEV_SKIP_GUIDE = true;
export default function Lector() {
  const [permission, requestPermission] = useCameraPermissions();
  const [currentScreen, setCurrentScreen] = useState<Screen>('initial');
  const [photo, setPhoto] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState<string>('');
  const cameraRef = useRef<CameraView>(null);

  // 🔦 Estados para flash y luz
  const [flashMode, setFlashMode] = useState<'off' | 'on'>('off');
  const [lightLevel, setLightLevel] = useState<number>(0);

  // 📋 Estados para guía paso a paso
  const [guidanceStep, setGuidanceStep] = useState<number>(0);
  const [isGuidanceActive, setIsGuidanceActive] = useState<boolean>(false);

  // 👆 Estados para doble toque
  const [tapCount, setTapCount] = useState<number>(0);
  const [tapTimeout, setTapTimeout] = useState<NodeJS.Timeout | null>(null);

  // 🔦 Detección automática de luz y activación de flash
  useEffect(() => {
    let subscription: any;

    if (currentScreen === 'camera') {
      // Intentar suscribirse al sensor de luz
      LightSensor.isAvailableAsync().then((available) => {
        if (available) {
          subscription = LightSensor.addListener(({ illuminance }) => {
            setLightLevel(illuminance);
            
            // Si hay poca luz (menos de 100 lux), activar flash
            if (illuminance < 100 && flashMode === 'off') {
              setFlashMode('on');
              Speech.speak(
                "Luz baja detectada. Activando flash automáticamente",
                { language: "es-ES", rate: 1.0 }
              );
              Vibration.vibrate(200);
            } 
            // Si hay buena luz y flash está encendido, apagarlo
            else if (illuminance >= 150 && flashMode === 'on') {
              setFlashMode('off');
              Speech.speak(
                "Buena iluminación detectada",
                { language: "es-ES", rate: 1.0 }
              );
            }
          });
          
          LightSensor.setUpdateInterval(1000); // Actualizar cada segundo
        } else {
          console.log('⚠️ Sensor de luz no disponible');
        }
      });
    }

    return () => {
      if (subscription) {
        subscription.remove();
      }
    };
  }, [currentScreen, flashMode]);

// 📋 Guía paso a paso cuando abre la cámara
useEffect(() => {
  if (currentScreen !== 'camera') return;

  if (DEV_SKIP_GUIDE) {
    setGuidanceStep(GUIDANCE_STEPS.length);
    return;
  }

  if (!isGuidanceActive) {
    setIsGuidanceActive(true);
    setGuidanceStep(0);
    startStepByStepGuidance();
  }
}, [currentScreen, isGuidanceActive]);

  const startStepByStepGuidance = () => {
    let currentStep = 0;

    const speakStep = () => {
      if (currentStep >= GUIDANCE_STEPS.length) {
        setGuidanceStep(GUIDANCE_STEPS.length);
        Vibration.vibrate([0, 100, 100, 100]); // Triple vibración = listo
        return;
      }

      const step = GUIDANCE_STEPS[currentStep];
      setGuidanceStep(currentStep);

      Speech.speak(step.message, {
        language: "es-ES",
        rate: 0.9,
        onDone: () => {
          currentStep++;
          setTimeout(() => {
            speakStep();
          }, 800);
        }
      });

      Vibration.vibrate(100);
    };

    speakStep();
  };

  // 🔄 Recordatorios periódicos mientras espera captura
  useEffect(() => {
    let reminderInterval: NodeJS.Timeout;

    if (currentScreen === 'camera' && guidanceStep >= GUIDANCE_STEPS.length) {
      reminderInterval = setInterval(() => {
        const reminders = [
          "Mantén el celular quieto",
          "Recuerda tocar dos veces para capturar"
        ];
        
        const randomReminder = reminders[Math.floor(Math.random() * reminders.length)];
        Speech.speak(randomReminder, { language: "es-ES", rate: 0.95 });
      }, 15000); // Cada 15 segundos
    }

    return () => {
      if (reminderInterval) {
        clearInterval(reminderInterval);
      }
    };
  }, [currentScreen, guidanceStep]);

  // 👆 Manejo de doble toque
  const handleDoubleTap = () => {
    // No permitir toques hasta que termine la guía
    if (guidanceStep < GUIDANCE_STEPS.length) {
      Speech.speak("Espera a que termine la guía", { language: "es-ES", rate: 1.0 });
      return;
    }

    const newTapCount = tapCount + 1;
    setTapCount(newTapCount);

    Vibration.vibrate(50);

    if (newTapCount === 1) {
      // Primer toque
      Speech.speak("Toca de nuevo para confirmar y capturar", { 
        language: "es-ES", 
        rate: 1.1 
      });

      // Resetear después de 2 segundos si no toca de nuevo
      const timeout = setTimeout(() => {
        setTapCount(0);
        Speech.speak("Captura cancelada", { language: "es-ES", rate: 1.0 });
        Vibration.vibrate(300);
      }, 2000);

      setTapTimeout(timeout);
    } 
    else if (newTapCount === 2) {
      // Segundo toque - CAPTURAR
      if (tapTimeout) clearTimeout(tapTimeout);
      setTapCount(0);

      Speech.speak("Capturando foto", { language: "es-ES", rate: 1.0 });
      Vibration.vibrate([0, 100, 50, 100]); // Doble vibración

      takePicture();
    }
  };

  const takePicture = async () => {
    if (!cameraRef.current) return;

    try {
      const picture = await cameraRef.current.takePictureAsync({
        quality: 0.6,
        base64: false,
      });
      
      console.log('📸 Foto tomada:', picture.uri);
      Vibration.vibrate(200);
      
      setPhoto(picture.uri);
      setCurrentScreen('processing');
      
      // Detener guías
      Speech.stop();
      setIsGuidanceActive(false);
      
      await processImageOCR(picture.uri);
      
    } catch (error) {
      console.error('❌ Error al tomar foto:', error);
      Speech.speak('Error al tomar la foto. Intenta de nuevo', { language: "es-ES" });
      setCurrentScreen('initial');
    }
  };

  const processImageOCR = async (imageUri: string) => {
    try {
      console.log('🔍 Procesando OCR...');
      
      Speech.speak("Procesando imagen. Esto puede tardar unos segundos", { 
        language: "es-ES",
        rate: 0.95 
      });
      
      const formData = new FormData();
      const filename = imageUri.split('/').pop() || 'photo.jpg';

      // Leer el archivo real de la foto y convertirlo en un "paquete" válido
      const fileResponse = await fetch(imageUri);
      const fileBlob = await fileResponse.blob();

      formData.append('file', fileBlob, filename);

      console.log('📤 Enviando imagen al backend...');

      const response = await fetch(`${BACKEND_URL}/ocr-upload`, {
        method: 'POST',
        body: formData,
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      console.log('📥 Respuesta recibida:', response.status);

      const contentType = response.headers.get('content-type');
      
      if (!contentType || !contentType.includes('application/json')) {
        const text = await response.text();
        console.error('❌ Respuesta no es JSON:', text.substring(0, 200));
        throw new Error('El servidor está hibernado o hay un error. Intenta de nuevo en 30 segundos.');
      }

      const data = await response.json();

      if (!response.ok) {
        const errorMsg = data.error || 'Error en el servidor';
        const suggestion = data.suggestion || '';
        throw new Error(errorMsg + (suggestion ? '. ' + suggestion : ''));
      }

      const text = data.text || '';
      
      if (!text || text.trim().length === 0) {
        throw new Error('No se detectó texto en la imagen. Intenta acercarte más al texto o con mejor iluminación.');
      }

      console.log('✅ Texto extraído:', text.substring(0, 100) + '...');
      
      setExtractedText(text);
      setError('');
      setCurrentScreen('audio');
      
      Speech.speak("Texto detectado correctamente. Reproduciendo", { 
        language: "es-ES",
        rate: 1.0 
      });
      
      setTimeout(() => playAudio(text), 1500);
      
    } catch (error: any) {
      console.error('❌ Error en OCR:', error);
      setError(error.message || 'Error al procesar la imagen');
      
      Speech.speak(
        error.message || 'No se pudo procesar la imagen. Intenta de nuevo',
        { language: "es-ES", rate: 0.9 }
      );
      
      Vibration.vibrate([0, 300, 200, 300]);
      
      setTimeout(() => {
        setCurrentScreen('initial');
      }, 3000);
    }
  };

  const playAudio = async (textToSpeak?: string) => {
    const text = textToSpeak || extractedText;
    
    if (!text) {
      Speech.speak('No hay texto para reproducir', { language: "es-ES" });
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
          Speech.speak("Audio finalizado. Toca para reiniciar o tomar otra foto", { 
            language: "es-ES",
            rate: 0.9 
          });
        },
        onError: (error) => {
          console.error('❌ Error en audio:', error);
          setIsPlaying(false);
          Speech.speak('Error al reproducir el audio', { language: "es-ES" });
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
    Vibration.vibrate(100);
  };

  const restartAudio = () => {
    stopAudio();
    Speech.speak("Reiniciando audio", { language: "es-ES", rate: 1.0 });
    setTimeout(() => playAudio(), 500);
  };

  const resetToInitial = () => {
    stopAudio();
    setPhoto(null);
    setExtractedText('');
    setError('');
    setGuidanceStep(0);
    setIsGuidanceActive(false);
    setTapCount(0);
    setCurrentScreen('initial');
    
    Speech.speak("Volviendo al inicio", { language: "es-ES", rate: 1.0 });
    Vibration.vibrate(150);
  };

  // Pantallas sin cambios (loading y permisos)
  if (!permission) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#fff" />
        <Text style={styles.loading}>Cargando permisos...</Text>
      </View>
    );
  }

  if (!permission.granted) {
    Speech.speak(
      "Esta aplicación necesita acceso a la cámara para funcionar. Por favor concede el permiso.",
      { language: "es-ES", rate: 0.9 }
    );
    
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
            onPress={() => {
              setCurrentScreen('camera');
              Speech.speak(
                "Abriendo cámara. Escucha las instrucciones",
                { language: "es-ES", rate: 1.0 }
              );
              Vibration.vibrate(100);
            }}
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
        <CameraView 
          style={styles.camera} 
          facing="back" 
          ref={cameraRef}
          flash={flashMode}
        >
          {/* Toda la pantalla es clickeable - Doble toque */}
          <TouchableOpacity 
            style={styles.fullScreenTouchable}
            onPress={handleDoubleTap}
            activeOpacity={0.8}
            accessible={true}
            accessibilityLabel="Toca dos veces para capturar foto"
            accessibilityHint="Primer toque para preparar, segundo toque para confirmar"
          >
            <View style={styles.cameraOverlay}>
              {/* Indicador visual de toques */}
              <View style={styles.tapIndicator}>
                <Text style={styles.tapIndicatorText}>
                  {tapCount === 0 
                    ? "TOCA 2 VECES PARA CAPTURAR" 
                    : "TOCA UNA VEZ MÁS"}
                </Text>
                {tapCount > 0 && (
                  <View style={styles.tapCountDot} />
                )}
              </View>

              {/* Indicador de paso de guía */}
              {guidanceStep < GUIDANCE_STEPS.length && (
                <View style={styles.guidanceIndicator}>
                  <Text style={styles.guidanceText}>
                    Paso {guidanceStep + 1} de {GUIDANCE_STEPS.length}
                  </Text>
                </View>
              )}

              {/* Indicador de flash */}
              {flashMode === 'on' && (
                <View style={styles.flashIndicator}>
                  <Text style={styles.flashText}>🔦 FLASH ACTIVO</Text>
                </View>
              )}
            </View>
          </TouchableOpacity>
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
};