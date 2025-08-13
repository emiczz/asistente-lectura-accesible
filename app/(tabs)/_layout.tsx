import React from 'react';
import { SafeAreaView, View, Text, StyleSheet, StatusBar } from 'react-native';

const App = () => {
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />

      <View style={styles.header}>
        <Text style={styles.headerText}>Encabezado</Text>
      </View>

      <View style={styles.content}>
        <Text style={styles.contentText}>Contenido principal</Text>
      </View>

          <View style={styles.content}>
        <Text style={styles.contentText}>Contenido principal</Text>
      </View>
      

      <View style={styles.footer}>
        <Text style={styles.footerText}>Pie de página</Text>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  header: {
    padding: 20,
    backgroundColor: '#6200EE',
  },
  headerText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
  },
  content: {
    flex: 1,
    padding: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  contentText: {
    fontSize: 18,
    color: '#333333',
  },
  footer: {
    padding: 15,
    backgroundColor: '#EEEEEE',
    alignItems: 'center',
  },
  footerText: {
    color: '#888888',
  },
});

export default App;

