import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const AsistenteVirtual = () => {
	return (
		<View style={styles.container}>
			<Text style={styles.title}>Asistente Virtual para Ciegos</Text>
			<TouchableOpacity style={styles.circularButton} onPress={() => {
				console.log('Botón de cámara presionado');
			}}>
				<Text style={styles.buttonText}>Abrir Cámara</Text>
			</TouchableOpacity>
		</View>
	);
};

const styles = StyleSheet.create({
	container: {
		flex: 1,
		justifyContent: 'center',
		alignItems: 'center',
		backgroundColor: '#000',
	},
	title: {
		fontSize: 24,
		fontWeight: 'bold',
		color: '#fff',
		marginBottom: 40,
	},
	circularButton: {
		backgroundColor: '#888',
		width: 400,
		height: 400,
		borderRadius: 300,
		justifyContent: 'center',
		alignItems: 'center',
	},
	buttonText: {
		color: '#fff',
		fontSize: 20,
		fontWeight: 'bold',
		textAlign: 'center',
	},
});

export default AsistenteVirtual;