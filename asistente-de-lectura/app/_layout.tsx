import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Image, ImageBackground, Text, TouchableOpacity, View } from 'react-native';
import styles from './styles.js';

export default function CameraScreen() {
	const [permission, requestPermission] = useCameraPermissions();
	const [isCameraOpen, setIsCameraOpen] = useState(false);
	const [photo, setPhoto] = useState<string | null>(null); // 👉 guarda la foto tomada
	const cameraRef = useRef<CameraView>(null);

	const takePicture = async () => {
		if (cameraRef.current) {
			const picture = await cameraRef.current.takePictureAsync();
			console.log('Foto tomada:', picture.uri);
			setPhoto(picture.uri);   // 👉 guarda la URI de la foto
			setIsCameraOpen(false);  // 👉 cierra la cámara después de tomar la foto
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
				<>
					{/* 👉 Muestra la última foto tomada si existe */}
					{photo && (
						<Image source={{ uri: photo }} style={styles.preview} />
					)}

					<TouchableOpacity onPress={() => setIsCameraOpen(true)} style={styles.openButtonContainer}>
						<ImageBackground
							source={require('./img/camara-img.png')}
							style={styles.openButton}
							imageStyle={styles.openButtonImage}
						>
							<Text style={styles.openButtonText}></Text>
						</ImageBackground>
					</TouchableOpacity>
				</>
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
