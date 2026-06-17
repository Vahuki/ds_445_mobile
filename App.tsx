import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, Dimensions, Button, TouchableOpacity, Alert } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Speech from 'expo-speech';

// Cấu hình địa chỉ IP LAN để điện thoại giao tiếp với Backend
const API_URL = 'http://192.168.140.1:8000';
const WS_URL = API_URL.replace(/^http/, 'ws') + '/ws/predict';

type Detection = {
  label: string;
  confidence: number;
  box: { x: number; y: number; w: number; h: number };
  group: string;
};

const SIGN_MAP: Record<string, string> = {
  'OTHER': 'Biển báo khác',
  'P-102': 'Cấm đi ngược chiều',
  'P-103A': 'Cấm ô tô',
  'P-103B': 'Cấm ô tô rẽ phải',
  'P-103C': 'Cấm ô tô rẽ trái',
  'P-104': 'Cấm xe máy',
  'P-106A': 'Cấm ô tải',
  'P-106B': 'Cấm ô tô tải > 2.5T',
  'P-107A': 'Cấm xe khách, xe máy',
  'P-112': 'Cấm người đi bộ',
  'P-115': 'Hạn chế trọng lượng',
  'P-117': 'Hạn chế chiều cao',
  'P-123A': 'Cấm rẽ trái',
  'P-123B': 'Cấm rẽ phải',
  'P-124A': 'Cấm quay đầu',
  'P-124B': 'Cấm ô tô quay đầu',
  'P-124C': 'Cấm rẽ trái và quay đầu',
  'P-125': 'Cấm vượt',
  'P-127': 'Tốc độ tối đa',
  'P-128': 'Cấm sử dụng còi',
  'P-130': 'Cấm dừng và đỗ',
  'P-131A': 'Cấm đỗ xe',
  'P-137': 'Cấm đi thẳng và rẽ',
  'P-245A': 'Đi chậm',
  'W-201A': 'Chỗ ngoặt vòng trái',
  'W-201B': 'Chỗ ngoặt vòng phải',
  'W-202A': 'Nhiều chỗ ngoặt',
  'W-202B': 'Nhiều chỗ ngoặt (Trái)',
  'W-203B': 'Đường hẹp phải',
  'W-203C': 'Đường hẹp trái',
  'W-205A': 'Đường giao nhau',
  'W-205B': 'Giao nhau (Ngã ba)',
  'W-205D': 'Giao nhau (Ngã ba)',
  'W-207A': 'Giao đường không ưu tiên',
  'W-207B': 'Giao đường không ưu tiên',
  'W-207C': 'Giao đường không ưu tiên',
  'W-208': 'Giao đường ưu tiên',
  'W-209': 'Có tín hiệu đèn',
  'W-210': 'Giao đường sắt',
  'W-212': 'Cầu hẹp',
  'W-219': 'Dốc xuống nguy hiểm',
  'W-224': 'Người đi bộ cắt ngang',
  'W-225': 'Trẻ em',
  'W-227': 'Công trường',
  'W-233': 'Nguy hiểm khác',
  'W-235': 'Đường đôi',
  'W-245A': 'Đi chậm',
  'R-301A': 'Phải theo (Thẳng)',
  'R-301B': 'Phải theo (Phải)',
  'R-301C': 'Phải theo (Trái)',
  'R-301D': 'Phải theo (Trái)',
  'R-301E': 'Phải theo (Phải)',
  'R-302A': 'Vòng chướng ngại vật (Trái)',
  'R-302B': 'Vòng chướng ngại vật (Phải)',
  'R-303': 'Giao nhau vòng xuyến',
  'R-411': 'Hướng đi mỗi làn',
  'R-412A': 'Làn ô tô khách',
  'R-412B': 'Làn ô tô con',
  'R-412C': 'Làn ô tô tải',
  'R-412D': 'Làn xe máy',
  'R-407A': 'Đường một chiều',
  'R-409': 'Chỗ quay xe',
  'R-425': 'Bệnh viện',
  'R-434': 'Bến xe buýt',
  'I-407A': 'Đường một chiều',
  'I-408': 'Nơi đỗ xe',
  'I-409': 'Chỗ quay xe',
  'I-423A': 'Đường đi bộ sang ngang',
  'I-424A': 'Cầu vượt đi bộ',
  'I-425': 'Bệnh viện',
  'I-434': 'Bến xe buýt',
  'S-509A': 'Biển phụ chỉ hướng',
};

export default function App() {
  const [permission, requestPermission] = useCameraPermissions();
  const [detections, setDetections] = useState<Detection[]>([]);
  const cameraRef = useRef<CameraView>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const isPredicting = useRef(false);
  const lastSpokenRef = useRef<Record<string, number>>({});

  const [connectionStatus, setConnectionStatus] = useState<string>('Đang kết nối...');

  // Dimensions of the screen for scaling
  const screenWidth = Dimensions.get('window').width;
  const screenHeight = Dimensions.get('window').height;
  const photoSize = useRef({ w: 1, h: 1 });

  useEffect(() => {
    let reconnectTimer: NodeJS.Timeout;

    const connectWS = () => {
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnectionStatus('Đã kết nối máy chủ');
        isPredicting.current = false;
      };

      ws.onclose = () => {
        setConnectionStatus('Mất kết nối. Đang thử lại...');
        isPredicting.current = false;
        reconnectTimer = setTimeout(connectWS, 3000);
      };

      ws.onerror = () => {
        setConnectionStatus('Lỗi kết nối');
        isPredicting.current = false;
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.detections) {
            const mappedDetections = data.detections.map((d: any) => ({
              ...d,
              label: SIGN_MAP[d.label.toUpperCase()] || d.label
            }));
            setDetections(mappedDetections);
            
            mappedDetections.forEach((d: any) => {
              const now = Date.now();
              const lastSpoken = lastSpokenRef.current[d.label] || 0;
              if (now - lastSpoken > 5000) {
                lastSpokenRef.current[d.label] = now;
                Speech.speak(d.label, { 
                  rate: 1.1,
                  onError: (e) => console.log('Speech error:', e)
                });
              }
            });
          }
        } catch (e) {
          console.log(e);
        } finally {
          isPredicting.current = false;
        }
      };
    };

    connectWS();

    return () => {
      clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, []);

  useEffect(() => {
    const interval = setInterval(async () => {
      if (!cameraRef.current || isPredicting.current || wsRef.current?.readyState !== WebSocket.OPEN) return;
      
      let failSafeTimer: NodeJS.Timeout;
      try {
        isPredicting.current = true;
        
        // Failsafe: reset sau 5 giây nếu không nhận được phản hồi
        failSafeTimer = setTimeout(() => {
          isPredicting.current = false;
        }, 5000);

        const photo = await cameraRef.current.takePictureAsync({
          quality: 0.3,
          base64: true,
          shutterSound: false,
        });
        
        if (photo?.base64) {
          if (photo.width && photo.height) {
            photoSize.current = { w: photo.width, h: photo.height };
          }
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(photo.base64);
          } else {
            clearTimeout(failSafeTimer);
            isPredicting.current = false;
          }
        } else {
          clearTimeout(failSafeTimer);
          isPredicting.current = false;
        }
      } catch (e) {
        if (failSafeTimer!) clearTimeout(failSafeTimer);
        isPredicting.current = false;
      }
    }, 1500); // Tăng thời gian chụp ảnh lên mỗi 1.5 giây để tránh nháy camera liên tục

    return () => clearInterval(interval);
  }, []);

  if (!permission) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <Text>Đang tải quyền camera...</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={{ textAlign: 'center', marginBottom: 16 }}>Vui lòng cấp quyền camera để ứng dụng hoạt động</Text>
        <Button onPress={requestPermission} title="Cấp quyền Camera" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView style={styles.camera} ref={cameraRef} facing="back" />
      
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {detections.map((d: any, i) => {
          let pw = photoSize.current.w;
          let ph = photoSize.current.h;

          // Trên mobile, ảnh dọc có thể trả về width > height
          if (screenWidth < screenHeight && pw > ph) {
            pw = photoSize.current.h;
            ph = photoSize.current.w;
          }

          const screenRatio = screenWidth / screenHeight;
          const photoRatio = pw / ph;

          let renderWidth = screenWidth;
          let renderHeight = screenHeight;
          let offsetX = 0;
          let offsetY = 0;

          // Bù trừ việc CameraView tự scale theo dạng "cover"
          if (photoRatio > screenRatio) {
            renderHeight = screenHeight;
            renderWidth = screenHeight * photoRatio;
            offsetX = (renderWidth - screenWidth) / 2;
          } else {
            renderWidth = screenWidth;
            renderHeight = screenWidth / photoRatio;
            offsetY = (renderHeight - screenHeight) / 2;
          }

          const scaleX = renderWidth / pw;
          const scaleY = renderHeight / ph;
          
          const box = d.bounding_box;
          if (!box) return null;

          // Tính toán tạo độ bounding box
          const left = box.x1 * scaleX - offsetX;
          const top = box.y1 * scaleY - offsetY;
          const width = (box.x2 - box.x1) * scaleX;
          const height = (box.y2 - box.y1) * scaleY;

          return (
            <View key={i} style={[styles.box, { left, top, width, height }]}>
              <Text style={styles.label}>{d.label}</Text>
            </View>
          );
        })}
      </View>

      {/* Status Overlay */}
      <View style={[styles.statusContainer, { flexDirection: 'row', alignItems: 'center' }]}>
        <Text style={styles.statusText}>Trạng thái: {connectionStatus}</Text>
        <TouchableOpacity 
          style={{ marginLeft: 10, padding: 4, paddingHorizontal: 8, backgroundColor: '#3b82f6', borderRadius: 4 }}
          onPress={() => {
            Alert.alert(
              'Bắt đầu Test', 
              'Nếu bạn không nghe thấy gì sau thông báo này, có nghĩa là dịch vụ Đọc giọng nói (Google TTS) trên điện thoại đã bị tắt hoặc lỗi hệ điều hành.'
            );
            try {
              Speech.speak('Kiểm tra loa thành công', {
                onError: (e) => Alert.alert('Lỗi', String(e))
              });
            } catch (e) {
              Alert.alert('Lỗi hệ thống', String(e));
            }
          }}
        >
          <Text style={{ color: 'white', fontSize: 12, fontWeight: 'bold' }}>Test Loa</Text>
        </TouchableOpacity>
      </View>

      {/* Results Overlay */}
      <View style={styles.resultsContainer}>
        <Text style={styles.resultsTitle}>Nhận diện hiện tại:</Text>
        {detections.length === 0 ? (
          <Text style={styles.noResultText}>Đang quét biển báo...</Text>
        ) : (
          detections.map((d: any, i) => (
            <Text key={i} style={styles.resultItem}>
              • {d.label} ({(d.confidence * 100).toFixed(1)}%)
            </Text>
          ))
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { 
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'black' 
  },
  camera: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 0,
  },
  box: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#2563EB',
    backgroundColor: 'rgba(37,99,235,0.2)',
    borderRadius: 4,
    zIndex: 1,
  },
  label: { 
    color: 'white', 
    backgroundColor: '#2563EB', 
    paddingHorizontal: 4,
    paddingVertical: 2,
    fontSize: 12,
    fontWeight: 'bold',
    alignSelf: 'flex-start'
  },
  statusContainer: {
    position: 'absolute',
    top: 50,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    zIndex: 2,
  },
  statusText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '500',
  },
  resultsContainer: {
    position: 'absolute',
    bottom: 40,
    left: 20,
    right: 20,
    backgroundColor: 'rgba(0,0,0,0.7)',
    padding: 16,
    borderRadius: 12,
  },
  resultsTitle: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  noResultText: {
    color: '#ccc',
    fontSize: 14,
    fontStyle: 'italic',
  },
  resultItem: {
    color: '#4ade80',
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 4,
  }
});
