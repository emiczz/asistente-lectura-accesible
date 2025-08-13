import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, ImageBackground, Text, TouchableOpacity, View } from 'react-native'; // Importa ImageBackground
import styles from './styles.js';

export default function CameraScreen() {
	const [permission, requestPermission] = useCameraPermissions();
	const [isCameraOpen, setIsCameraOpen] = useState(false);
	const cameraRef = useRef<CameraView>(null);

	const takePicture = async () => {
		if (cameraRef.current) {
			const photo = await cameraRef.current.takePictureAsync();
			console.log('Foto tomada:', photo);
		}
	};

	if (!permission) {
		return (
			<View style={styles.loadingContainer}>
				<ActivityIndicator size="large" color="white" />
				<Text style={styles.loading}>Cargando permisos...</Text>
			</View>
		);
	}

	if (!permission.granted) {
		return (
			<View style={styles.permissionContainer}>
				<Text style={styles.permissionText}>Se necesita permiso para usar la cámara</Text>
				<TouchableOpacity style={styles.permissionButton} onPress={requestPermission}>
					<Text style={styles.permissionButtonText}>Conceder permiso</Text>
				</TouchableOpacity>
			</View>
		);
	}

	return (
		<View style={styles.cameraContainer}>
			{!isCameraOpen ? (
				<TouchableOpacity onPress={() => setIsCameraOpen(true)} style={styles.openButtonContainer}>
					<ImageBackground
						source={require('./img/camara-img.png')} // Ajusta esta ruta a la ubicación de tu imagen
						style={styles.openButton}
						imageStyle={styles.openButtonImage}
					>
						<Text style={styles.openButtonText}></Text>
					</ImageBackground>
				</TouchableOpacity>
			) : (
				<CameraView style={styles.camera} facing="back" ref={cameraRef}>
					<TouchableOpacity style={styles.captureButton} onPress={takePicture}>
						<Text style={styles.captureButtonText}>Capturar</Text>
					</TouchableOpacity>
				</CameraView>
			)}
		</View>
	);
}