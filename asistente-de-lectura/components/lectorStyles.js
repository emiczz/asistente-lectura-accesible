import { StyleSheet, Dimensions } from 'react-native';

const { width, height } = Dimensions.get('window');

export default StyleSheet.create({
  // ============================================
  // CONTENEDORES GENERALES
  // ============================================
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  gradientBackground: {
    flex: 1,
    backgroundColor: '#0d0432ff',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },

  // ============================================
  // PANTALLA 1: INICIAL
  // ============================================
  cameraIconContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 30,
  },
  cameraIconCircle: {
    width: 350,
    height: 350,
    borderRadius: 180,
    backgroundColor: 'white',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#ffffffff',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 1,
    shadowRadius: 12,
    elevation: 10,
  },
  cameraIcon: {
    fontSize: 140,
  },
  instructionText: {
    fontSize: 23,
    fontWeight: '600',
    color: '#ffffffff',
    textAlign: 'center',
    paddingHorizontal: 40,
    marginTop: 20,
  },

  // ============================================
  // PANTALLA 2: CÁMARA
  // ============================================
  camera: {
    flex: 1,
    width: '100%',
  },
  cameraOverlay: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 50,
  },
  frameGuide: {
  position: 'absolute',
  top: '10%',
  left: '8%',
  right: '8%',
  aspectRatio: 0.48,  // Proporción tipo A4 (21x29.7cm)
  borderWidth: 3,
  borderColor: '#ddff00ff',
  borderStyle: 'dashed',
  borderRadius: 10,
  },  
  cameraInstruction: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 'white',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    textAlign: 'center',
  },
  captureButton: {
    width: 190,
    height: 190,
    borderRadius: 100,
    backgroundColor: 'white',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: '#958b8bff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 10,
  },
  captureButtonInner: {
    width: 160,
    height: 160,
    borderRadius: 100,
    backgroundColor: '#8e8c8cff',
  },

  // ============================================
  // PANTALLA 3: PROCESANDO
  // ============================================
  processingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  processingText: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#ffffffff',
    marginBottom: 30,
  },
  processingImage: {
    width: width * 0.75,
    height: height * 0.45,
    borderRadius: 20,
    marginBottom: 30,
    borderWidth: 4,
    borderColor: 'white',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  processingSpinner: {
    marginTop: 20,
    transform: [{ scale: 1.5 }],
  },
  processingSubtext: {
    fontSize: 16,
    color: '#e7e7e7ff',
    marginTop: 20,
  },

  // ============================================
  // PANTALLA 4: AUDIO
  // ============================================
  audioContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  audioIconContainer: {
    marginBottom: 20,
  },
  audioIconCircle: {
    width: 280,
    height: 280,
    borderRadius: 150,
    backgroundColor: 'white',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 10,
  },
  audioIcon: {
    fontSize: 100,
  },
  audioStatus: {
    fontSize: 20,
    fontWeight: '600',
    color: '#fefefeff',
    marginBottom: 20,
  },
  waveformContainer: {
    marginVertical: 20,
  },
  waveform: {
    fontSize: 35,
    color: '#4A90E2',
    letterSpacing: 5,
    fontWeight: 'bold',
  },
  controlsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '70%',
    marginVertical: 30,
  },
  controlButton: {
    backgroundColor: 'white',
    width: 75,
    height: 75,
    borderRadius: 37.5,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 6,
  },
  controlIcon: {
    fontSize: 35,
  },
  textPreviewContainer: {
    backgroundColor: 'white',
    borderRadius: 15,
    padding: 20,
    width: '90%',
    marginTop: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 4,
  },
  textPreviewLabel: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#666',
    marginBottom: 8,
  },
  textPreview: {
    fontSize: 16,
    color: '#333',
    lineHeight: 24,
  },

  // ============================================
  // PERMISOS Y LOADING
  // ============================================
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1a1a1a',
  },
  loading: {
    color: 'white',
    marginTop: 20,
    fontSize: 16,
  },
  permissionContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1a1a1a',
    padding: 30,
  },
  permissionText: {
    color: 'white',
    fontSize: 18,
    textAlign: 'center',
    marginBottom: 30,
    lineHeight: 26,
  },
  permissionButton: {
    backgroundColor: '#4A90E2',
    paddingVertical: 16,
    paddingHorizontal: 40,
    borderRadius: 25,
    shadowColor: '#4A90E2',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 6,
  },
  permissionButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  // Agregar al final de tus estilos existentes:

fullScreenTouchable: {
  flex: 1,
  width: '100%',
  height: '100%',
},
tapIndicator: {
  position: 'absolute',
  top: 80,
  alignSelf: 'center',
  backgroundColor: 'rgba(0, 0, 0, 0.85)',
  paddingHorizontal: 30,
  paddingVertical: 20,
  borderRadius: 15,
  alignItems: 'center',
},
tapIndicatorText: {
  color: '#FFFFFF',
  fontSize: 20,
  fontWeight: 'bold',
  textAlign: 'center',
},
tapCountDot: {
  width: 12,
  height: 12,
  borderRadius: 6,
  backgroundColor: '#4CAF50',
  marginTop: 10,
},
guidanceIndicator: {
  position: 'absolute',
  bottom: 120,
  alignSelf: 'center',
  backgroundColor: 'rgba(76, 175, 80, 0.9)',
  paddingHorizontal: 25,
  paddingVertical: 12,
  borderRadius: 20,
},
guidanceText: {
  color: '#FFFFFF',
  fontSize: 16,
  fontWeight: '600',
},
flashIndicator: {
  position: 'absolute',
  top: 20,
  right: 20,
  backgroundColor: 'rgba(255, 193, 7, 0.9)',
  paddingHorizontal: 15,
  paddingVertical: 8,
  borderRadius: 20,
},
flashText: {
  color: '#000',
  fontSize: 14,
  fontWeight: 'bold',
},
});

