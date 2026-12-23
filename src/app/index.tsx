// 대화 화면. 캐릭터가 없으면 캐릭터 화면으로 보낸다(백엔드도 캐릭터가 있어야 대화 기록을 돌려준다).
import { Link, Redirect, router, Stack, useFocusEffect } from 'expo-router';
import { Fragment, useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorView, Loading } from '@/components/StatusView';
import { api, notesFrom, readPhoto, streamChat, type Character, type Message } from '@/lib/api';
import { pickPhoto, takeTakenPhoto } from '@/lib/photo';
import { useSession } from '@/lib/session';

// 웹 화면과 같은 안내 문장. 읽은 글 앞에 붙여 입력창에 넣는다.
const PHOTO_PROMPT = '사진에서 읽은 글이야. 여기 있는 일정 중에 알려 줘야 할 게 있으면 약속으로 저장해 줘.';

export default function ChatScreen() {
  const session = useSession();
  if (session.status === 'loading') return <Loading />;
  if (session.status === 'error') return <ErrorView message={session.message} retry={session.retry} />;
  if (!session.me.has_character) return <Redirect href="/character" />;
  return <Chat ocrEnabled={session.config.ocr_enabled === true} />;
}

function Chat({ ocrEnabled }: { ocrEnabled: boolean }) {
  const [character, setCharacter] = useState<Character | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false); // 사진에서 글자를 읽는 중
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    (async () => {
      try {
        const [c, history] = await Promise.all([
          api<{ character: Character }>('/api/character'),
          api<Message[]>('/api/messages'),
        ]);
        setCharacter(c.character);
        setMessages(history.map(({ id, role, content }) => ({ id, role, content })));
      } catch (e) {
        setError(String((e as Error).message ?? e));
      }
    })();
  }, []);

  // 마지막 메시지(답을 받는 중인 메시지)의 글자를 이어 붙인다
  const appendToLast = (text: string) =>
    setMessages((prev) => {
      const next = prev.slice();
      const last = next[next.length - 1];
      next[next.length - 1] = { ...last, content: last.content + text };
      return next;
    });

  // 이번 답에서 기억한 것과 바뀐 약속을 마지막 답 아래에 붙인다
  const addNotes = (notes: string[]) =>
    setMessages((prev) => {
      const next = prev.slice();
      const last = next[next.length - 1];
      next[next.length - 1] = { ...last, notes: [...(last.notes ?? []), ...notes] };
      return next;
    });

  // 사진에서 읽은 글을 입력창에 넣는다. 잘못 읽을 수 있으므로 바로 보내지 않고 사용자가 확인한 뒤 보낸다.
  const fillFromPhoto = useCallback(async (base64: string) => {
    setReading(true);
    setError(null);
    try {
      const text = await readPhoto(base64);
      if (text) setInput((prev) => `${prev.trim() ? `${prev.trim()}\n` : ''}${PHOTO_PROMPT}\n${text}`);
      else setError('사진에서 글자를 찾지 못했어요. 밝은 곳에서 글자가 크게 보이게 다시 찍어 주세요.');
    } catch (e) {
      setError(`사진에서 글자를 읽지 못했어요. ${String((e as Error).message ?? e)}`);
    } finally {
      setReading(false);
    }
  }, []);

  // 카메라 화면에서 돌아오면 찍은 사진을 꺼내 읽는다
  useFocusEffect(
    useCallback(() => {
      const photo = takeTakenPhoto();
      if (photo) fillFromPhoto(photo);
    }, [fillFromPhoto]),
  );

  const pickFromLibrary = async () => {
    try {
      const photo = await pickPhoto();
      if (photo) await fillFromPhoto(photo);
    } catch (e) {
      setError(`사진첩을 열지 못했어요. ${String((e as Error).message ?? e)}`);
    }
  };

  const choosePhoto = () =>
    Alert.alert('사진으로 약속 만들기', '일정표나 안내문 사진의 글자를 읽어 입력창에 넣어요.', [
      { text: '취소', style: 'cancel' },
      { text: '사진첩에서 고르기', onPress: pickFromLibrary },
      { text: '카메라로 찍기', onPress: () => router.push('/camera') },
    ]);

  const send = async () => {
    const text = input.trim();
    if (!text || busy || reading) return;
    setInput('');
    setBusy(true);
    setError(null);
    setMessages((prev) => [...prev, { role: 'user', content: text }, { role: 'assistant', content: '' }]);
    try {
      await streamChat(text, (event) => {
        if (event.type === 'delta') appendToLast(String(event.text));
        if (event.type === 'error') setError(String(event.message));
        const notes = notesFrom(event);
        if (notes.length > 0) addNotes(notes);
      });
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  };

  return (
    // 헤더를 화면 안에 직접 그린다. iOS 26부터 기본 헤더가 화면 위에 겹쳐 배치되어 대화 목록 윗부분을 가리기 때문이다.
    <SafeAreaView style={styles.frame} edges={['top', 'bottom']}>
      <Stack.Screen options={{ headerShown: false, title: character ? `${character.avatar} ${character.name}` : '하루친구' }} />
      <View style={styles.header}>
        <View style={styles.headerSide} />
        <Text style={styles.headerTitle} numberOfLines={1}>
          {character ? `${character.avatar} ${character.name}` : '하루친구'}
        </Text>
        <View style={[styles.headerSide, styles.headerRight]}>
          <Link href="/character" style={styles.headerLink}>
            캐릭터
          </Link>
        </View>
      </View>
      {/* 웹 화면과 같은 문장. 대화를 넘겨도 늘 보이게 목록 밖에 둔다. */}
      <Text style={styles.aiNotice}>AI 캐릭터와의 대화입니다</Text>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scroll}
          contentContainerStyle={styles.list}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        >
          {messages.length === 0 ? <Text style={styles.empty}>첫 메시지를 보내 보세요.</Text> : null}
          {messages.map((m, i) => (
            <Fragment key={m.id ?? `local-${i}`}>
              <View style={[styles.bubble, m.role === 'user' ? styles.mine : styles.theirs]}>
                <Text style={m.role === 'user' ? styles.mineText : styles.theirsText}>{m.content || '…'}</Text>
              </View>
              {m.notes?.map((note, n) => (
                <Text key={n} style={styles.note}>
                  {note}
                </Text>
              ))}
            </Fragment>
          ))}
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </ScrollView>
        <View style={styles.inputRow}>
          {ocrEnabled ? (
            <Pressable
              style={[styles.photo, (busy || reading) && styles.sendOff]}
              onPress={choosePhoto}
              disabled={busy || reading}
              accessibilityRole="button"
              accessibilityLabel="사진으로 약속 만들기"
            >
              <Text style={styles.photoText}>📷</Text>
            </Pressable>
          ) : null}
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder={reading ? '사진에서 글자를 읽는 중…' : '메시지 보내기'}
            placeholderTextColor="#7A8190" // 폰이 어두운 모드면 기본색이 밝아져 흰 입력칸에서 안 보인다
            editable={!busy && !reading}
            multiline
            submitBehavior="submit"
            onSubmitEditing={send}
            returnKeyType="send"
          />
          <Pressable style={[styles.send, (busy || reading || !input.trim()) && styles.sendOff]} onPress={send} disabled={busy || reading}>
            <Text style={styles.sendText}>{busy ? '…' : '보내기'}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: '#fff' },
  screen: { flex: 1, backgroundColor: '#FAFAFB' },
  header: { flexDirection: 'row', alignItems: 'center', height: 48, paddingHorizontal: 8, borderBottomWidth: 1, borderColor: '#E6E8EC', backgroundColor: '#fff' },
  headerSide: { width: 72 },
  headerRight: { alignItems: 'flex-end' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: '#1F2430' },
  aiNotice: { paddingVertical: 6, textAlign: 'center', fontSize: 12, color: '#5B6270', backgroundColor: '#F3F4F6' },
  list: { padding: 16, gap: 8 },
  empty: { textAlign: 'center', color: '#5B6270', marginTop: 24 },
  bubble: { maxWidth: '82%', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 14 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#F7585C' },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#fff', borderWidth: 1, borderColor: '#E6E8EC' },
  mineText: { color: '#fff', fontSize: 15 },
  theirsText: { color: '#1F2430', fontSize: 15 },
  note: { alignSelf: 'flex-start', maxWidth: '82%', marginTop: -2, paddingHorizontal: 4, color: '#7A8190', fontSize: 12 },
  error: { color: '#D93D42', fontSize: 13, marginTop: 8 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, borderTopWidth: 1, borderColor: '#E6E8EC', backgroundColor: '#fff' },
  photo: { height: 42, justifyContent: 'center', paddingHorizontal: 4 },
  photoText: { fontSize: 22 },
  input: { flex: 1, minHeight: 42, maxHeight: 160, borderWidth: 1, borderColor: '#E6E8EC', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 },
  send: { backgroundColor: '#F7585C', borderRadius: 10, height: 42, paddingHorizontal: 14, justifyContent: 'center' },
  sendOff: { opacity: 0.5 },
  sendText: { color: '#fff', fontWeight: '700' },
  headerLink: { color: '#D93D42', fontWeight: '700', fontSize: 15, paddingHorizontal: 8 },
});
