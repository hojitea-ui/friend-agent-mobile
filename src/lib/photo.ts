// 사진 받기: 사진첩에서 고르기, 카메라 화면에서 찍은 사진을 대화 화면으로 넘기기.
// 사진은 base64 로 주고받는다. Android 의 Expo Go 에서는 돌려받은 파일 주소를 그대로 열지 못하는 경우가 있다.
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

// 백엔드는 한 장에 5MB 까지 받는다. 사진첩과 카메라 모두 화질을 낮춰 받는다.
export const PHOTO_QUALITY = 0.5;

// 보내기 전에 긴 변을 이 크기로 줄인다. 폰 카메라 원본은 커서 서버가 글자를 읽는 데 1분 넘게 걸리기도 한다.
const MAX_SIDE = 2000;

// 사진(base64)을 줄여 캐시 폴더의 파일로 돌려준다. 다 쓴 파일은 부르는 쪽이 지운다.
export async function shrinkPhoto(base64: string): Promise<File> {
  const original = new File(Paths.cache, `photo-${Date.now()}.jpg`);
  try {
    await original.write(base64, { encoding: 'base64' });
    let image = await ImageManipulator.manipulate(original.uri).renderAsync();
    if (Math.max(image.width, image.height) > MAX_SIDE) {
      const size = image.width >= image.height ? { width: MAX_SIDE, height: null } : { width: null, height: MAX_SIDE };
      image = await ImageManipulator.manipulate(image).resize(size).renderAsync();
    }
    const saved = await image.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
    return new File(saved.uri);
  } finally {
    if (original.exists) original.delete();
  }
}

// 사진첩을 띄워 한 장을 고른다. 고르지 않고 닫으면 null.
export async function pickPhoto(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: PHOTO_QUALITY,
    base64: true,
  });
  if (result.canceled) return null;
  const base64 = result.assets[0]?.base64;
  if (!base64) throw new Error('사진을 가져오지 못했어요. 다른 사진을 골라 주세요.');
  return base64;
}

// 카메라 화면이 찍은 사진을 두고 가면 대화 화면이 한 번만 꺼내 쓴다. 사진은 커서 화면 주소에 실어 보내지 않는다.
let taken: string | null = null;

export function leaveTakenPhoto(base64: string) {
  taken = base64;
}

export function takeTakenPhoto(): string | null {
  const photo = taken;
  taken = null;
  return photo;
}
