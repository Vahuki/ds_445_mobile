import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, Dimensions } from 'react-native';
import { Camera, CameraView } from 'expo-camera';
import * as Speech from 'expo-speech';

// Replace with your computer's local IP address (e.g., 192.168.1.10)
const API_URL = 'http://192.168.1.X:8000';
const WS_URL = API_URL.replace(/^http/, 'ws') + '/ws/predict';

type Detection = {
  label: string;
  confidence: number;
  box: { x: number; y: number; w: number; h: number };
  group: string;
};

export default function App() {
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [detections, setDetections] = useState<Detection[]>([]);
  const cameraRef = useRef<CameraView>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const isPredicting = useRef(false);
  const lastSpokenRef = useRef<Record<string, number>>({});

  useEffect(() => {
    (async () => {
      const { status } = await Camera.requestCameraPermissionsAsync();
      setHasPermission(status === 'granted');
    })();

    // Initialize WebSocket
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.detections) {
          // Normalize boxes assuming backend returns absolute pixels 
          // and we know the camera aspect ratio (approx 3:4 or 9:16)
          // For simplicity, we just pass them through here
          setDetections(data.detections);
          
          data.detections.forEach((d: any) => {
            const now = Date.now();
            const lastSpoken = lastSpokenRef.current[d.label] || 0;
            if (now - lastSpoken > 5000) {
              lastSpokenRef.current[d.label] = now;
              Speech.speak(d.label, { language: 'vi-VN', rate: 1.1 });
            }
          });
        }
      } catch (e) {
        console.log(e);
      } finally {
        isPredicting.current = false;
      }
    };

    return () => ws.close();
  }, []);

  // Simple polling to take pictures and send to WS
  // For a real app, react-native-vision-camera Frame Processors are recommended
  useEffect(() => {
    const interval = setInterval(async () => {
      if (!cameraRef.current || isPredicting.current || wsRef.current?.readyState !== WebSocket.OPEN) return;
      
      try {
        isPredicting.current = true;
        const photo = await cameraRef.current.takePictureAsync({
          quality: 0.3,
          base64: true,
          skipProcessing: true,
        });
        
        if (photo?.base64) {
          // Send base64 to server (needs base64 support on backend or convert to blob)
          // Note: A real implementation would send binary data directly
          wsRef.current.send(photo.base64);
        } else {
          isPredicting.current = false;
        }
      } catch (e) {
        isPredicting.current = false;
      }
    }, 500); // 2 FPS to avoid crashing the phone with takePictureAsync

    return () => clearInterval(interval);
  }, []);

  if (hasPermission === null) return <View />;
  if (hasPermission === false) return <Text>No access to camera</Text>;

  return (
    <View style={styles.container}>
      <CameraView style={styles.camera} ref={cameraRef} facing="back">
        {detections.map((d, i) => {
          // Dummy rendering, actual math needed to map backend pixels to screen dimension
          return (
            <View key={i} style={[styles.box, {
              left: 50, top: 50, width: 100, height: 100 // placeholder
            }]}>
              <Text style={styles.label}>{d.label}</Text>
            </View>
          );
        })}
      </CameraView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  camera: { flex: 1 },
  box: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: 'red',
    backgroundColor: 'rgba(255,0,0,0.2)'
  },
  label: { color: 'white', backgroundColor: 'red', padding: 2 }
});
