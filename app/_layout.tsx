import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useState } from 'react';
import './Camera.css';

export default function CameraScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  if (!permission) {
    return <div className="loading">Cargando permisos...</div>;
  }

  if (!permission.granted) {
    return (
      <div className="permission-container">
        <p>Se necesita permiso para usar la cámara</p>
        <button onClick={requestPermission}>Conceder permiso</button>
      </div>
    );
  }

  return (
    <div className="camera-container">
      {!isCameraOpen ? (
        <button className="open-button" onClick={() => setIsCameraOpen(true)}>
          Abrir cámara
        </button>
      ) : (
        <CameraView className="camera" facing="back" />
      )}
    </div>
  );
}