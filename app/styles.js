import { StyleSheet } from 'react-native';

const styles = StyleSheet.create({
	cameraContainer: {
		flex: 1,
		alignItems: 'center',
		justifyContent: 'center',
		backgroundColor: '#a1a1a1ff',
	},
	openButton: {
		width: 400,
		height: 400,
		borderRadius: 200,
		backgroundColor: '#000',
		justifyContent: 'center',
		alignItems: 'center',
		elevation: 9,
	},
	openButtonText: {
		color: 'white',
		fontSize: 16,
	},
	camera: {
		flex: 1,
		width: '100%',
		justifyContent: 'flex-end',
		alignItems: 'center',
	},
	loadingContainer: {
		flex: 1,
		justifyContent: 'center',
		alignItems: 'center',
		backgroundColor: '#111',
	},
	loading: {
		textAlign: 'center',
		marginTop: 20,
		color: 'white',
	},
	permissionContainer: {
		flex: 1,
		justifyContent: 'center',
		alignItems: 'center',
		backgroundColor: '#111',
	},
	permissionText: {
		textAlign: 'center',
		marginTop: 40,
		color: 'white',
	},
	permissionButton: {
		backgroundColor: '#43a047',
		paddingVertical: 10,
		paddingHorizontal: 16,
		borderRadius: 6,
		marginTop: 20,
	},
	permissionButtonText: {
		color: 'white',
	},
	captureButton: {
		backgroundColor: '#fff',
		borderRadius: 30,
		width: 60,
		height: 60,
		justifyContent: 'center',
		alignItems: 'center',
		marginBottom: 20,
	},
	captureButtonText: {
		color: '#000',
	},
});

export default styles;