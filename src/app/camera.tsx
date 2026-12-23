// 카메라 화면. 찍은 사진을 대화 화면으로 넘기고 닫힌다. 권한이 없으면 켜는 방법을 안내한다.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { leaveTakenPhoto, PHOTO_QUALITY } from '@/lib/photo';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function CameraScreen() {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const asked = useRef(false);
  const [ready, setReady] = useState(false);
  const [taking, setTaking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 처음 열면 권한을 한 번 묻는다. 거부하면 다시 묻지 않고 아래 안내를 보여 준다.
  useEffect(() => {
    if (!permission || permission.granted || !permission.canAskAgain || asked.current) return;
    asked.current = true;
    requestPermission().catch(() => setError('카메라 권한을 확인하지 못했어요.'));
  }, [permission, requestPermission]);

  // 폰 설정에서 권한을 켜고 돌아오면 다시 확인한다
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') getPermission().catch(() => {});
    });
    return () => subscription.remove();
  }, [getPermission]);

  const take = async () => {
    if (!camera.current || !ready || taking) return;
    setTaking(true);
    setError(null);
    try {
      const photo = await camera.current.takePictureAsync({ quality: PHOTO_QUALITY, base64: true });
      if (!photo?.base64) throw new Error('빈 사진');
      leaveTakenPhoto(photo.base64);
      close();
    } catch {
      setError('사진을 찍지 못했어요. 다시 눌러 주세요.');
      setTaking(false);
    }
  };

  return (
    // SafeAreaView는 이 화면에서 위쪽 여백이 빠져 '닫기'가 시계와 겹쳤다. 여백 값을 직접 넣는다.
    <View style={[styles.frame, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StatusBar style="light" />
      <Stack.Screen options={{ headerShown: false, title: '사진 찍기' }} />
      <View style={styles.top}>
        <Pressable onPress={close} hitSlop={12} accessibilityRole="button">
          <Text style={styles.close}>닫기</Text>
        </Pressable>
      </View>

      {permission?.granted ? (
        <>
          <CameraView
            ref={camera}
            style={styles.preview}
            facing="back"
            onCameraReady={() => setReady(true)}
            onMountError={() => setError('카메라를 열지 못했어요. 닫았다가 다시 열어 주세요.')}
          />
          <View style={styles.bottom}>
            <Text style={styles.guide}>밝은 곳에서 글자가 화면을 가득 채우게, 기울지 않게 찍어 주세요.</Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable
              style={[styles.shutter, (!ready || taking) && styles.off]}
              onPress={take}
              disabled={!ready || taking}
              accessibilityRole="button"
              accessibilityLabel="사진 찍기"
            />
          </View>
        </>
      ) : permission ? (
        <View style={styles.center}>
          <Text style={styles.title}>카메라 권한이 필요해요</Text>
          <Text style={styles.message}>
            {permission.canAskAgain
              ? '일정표를 찍으려면 카메라를 허용해 주세요. 허용하지 않아도 사진첩에서 고르기는 쓸 수 있어요.'
              : '폰 설정에서 이 앱의 권한 > 카메라를 허용한 뒤 돌아와 주세요. 허용하지 않아도 사진첩에서 고르기는 쓸 수 있어요.'}
          </Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable
            style={styles.button}
            onPress={() => {
              const next = permission.canAskAgain ? requestPermission() : Linking.openSettings();
              Promise.resolve(next).catch(() => setError('열지 못했어요. 폰 설정에서 직접 권한을 켜 주세요.'));
            }}
          >
            <Text style={styles.buttonText}>{permission.canAskAgain ? '카메라 허용하기' : '설정 열기'}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: '#111318' },
  top: { height: 48, paddingHorizontal: 16, justifyContent: 'center', alignItems: 'flex-start' },
  close: { color: '#fff', fontSize: 16, fontWeight: '700' },
  preview: { flex: 1 },
  bottom: { alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 16 },
  guide: { color: '#fff', fontSize: 14, textAlign: 'center' },
  shutter: { width: 68, height: 68, borderRadius: 34, backgroundColor: '#fff', borderWidth: 5, borderColor: '#F7585C' },
  off: { opacity: 0.4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  title: { color: '#fff', fontSize: 18, fontWeight: '700' },
  message: { color: '#D5D8DF', fontSize: 14, lineHeight: 21, textAlign: 'center' },
  error: { color: '#FFB4B6', fontSize: 13, textAlign: 'center' },
  button: { backgroundColor: '#F7585C', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 },
  buttonText: { color: '#fff', fontWeight: '700' },
});
