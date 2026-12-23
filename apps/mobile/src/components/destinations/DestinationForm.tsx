import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Destination, DestinationBody } from '@/api/destinations';
import { Button } from '@/components/Button';

type Header = { name: string; value: string };
const MAX_HEADERS = 20;
const toRows = (headers: Record<string, string> | undefined) => Object.entries(headers ?? {}).map(([name, value]) => ({ name, value }));
const inRange = (text: string, min: number, max: number) => /^\d+$/.test(text) && Number(text) >= min && Number(text) <= max;

type Props = { destination?: Destination; submitLabel: string; pending: boolean; onSubmit: (body: DestinationBody) => void };

// 목적지 만들기·수정 폼. 헤더 값은 응답에서 가려져 오므로(****) 수정 때 헤더를 바꾸지 않으면 headers를 빼고 보내 저장된 값을 지킨다.
// 바꿨으면 목록 전체를 보내므로 가려진 값이 남아 있으면 저장을 막는다
export function DestinationForm({ destination, submitLabel, pending, onSubmit }: Props) {
	const [name, setName] = useState(destination?.name ?? '');
	const [url, setUrl] = useState(destination?.url ?? '');
	const [headers, setHeaders] = useState<Header[]>(() => toRows(destination?.headers));
	const [timeout, setTimeoutSec] = useState(String((destination?.timeout_ms ?? 10000) / 1000));
	const [concurrency, setConcurrency] = useState(String(destination?.concurrency ?? 5));
	const setHeader = (i: number, patch: Partial<Header>) => setHeaders(headers.map((h, j) => (i === j ? { ...h, ...patch } : h)));
	// 처음 줄과 순서·이름·값까지 같으면 안 바꾼 것(바꿨다 되돌린 것 포함)
	const sendHeaders = !destination || JSON.stringify(headers) !== JSON.stringify(toRows(destination.headers));
	const masked = sendHeaders && headers.some((h) => h.name.trim() !== '' && h.value.trim().endsWith('****'));
	const valid = name.trim() !== '' && /^https?:\/\/.+/.test(url.trim()) && headers.every((h) => h.name.trim() === '' || h.value.trim() !== '') && !masked && inRange(timeout, 1, 30) && inRange(concurrency, 1, 100);

	const submit = () => {
		const body: DestinationBody = { name: name.trim(), url: url.trim(), timeout_ms: Number(timeout) * 1000, concurrency: Number(concurrency) };
		if (sendHeaders) {
			const picked = headers.filter((h) => h.name.trim() !== '');
			body.headers = picked.length ? Object.fromEntries(picked.map((h) => [h.name.trim(), h.value.trim()])) : null;
		}
		onSubmit(body);
	};

	return (
		<View style={styles.form}>
			<Field label="이름" value={name} onChange={setName} placeholder="예: 주문 서버" maxLength={100} />
			<Field label="주소" value={url} onChange={setUrl} placeholder="https://api.example.com/webhooks" maxLength={2048} />
			<Text style={styles.note}>받은 요청의 방식·경로·쿼리·헤더·본문을 그대로 이 주소로 보냅니다. 내부망 주소는 막힙니다.</Text>

			<Text style={styles.label}>덧붙일 헤더</Text>
			<Text style={styles.note}>고객 서버 인증 토큰 등. 암호화해 저장하고, 조회하면 값이 가려집니다.</Text>
			{headers.map((h, i) => (
				<View key={i} style={styles.headerRow}>
					<TextInput accessibilityLabel={`헤더 이름 ${i + 1}`} style={[styles.input, styles.grow]} placeholder="Authorization" value={h.name} onChangeText={(v) => setHeader(i, { name: v })} autoCapitalize="none" autoCorrect={false} />
					<TextInput accessibilityLabel={`헤더 값 ${i + 1}`} style={[styles.input, styles.grow]} placeholder="Bearer …" value={h.value} onChangeText={(v) => setHeader(i, { value: v })} autoCapitalize="none" autoCorrect={false} />
					<Pressable accessibilityRole="button" accessibilityLabel={`헤더 ${i + 1} 지우기`} onPress={() => setHeaders(headers.filter((_, j) => j !== i))}>
						<Text style={styles.danger}>지우기</Text>
					</Pressable>
				</View>
			))}
			{masked && <Text style={styles.warn}>가려진 값(****)은 다시 넣어야 저장됩니다.</Text>}
			{headers.length < MAX_HEADERS && (
				<View style={styles.start}>
					<Button label="헤더 추가" onPress={() => setHeaders([...headers, { name: '', value: '' }])} />
				</View>
			)}

			<Field label="타임아웃(초)" value={timeout} onChange={setTimeoutSec} numeric />
			<Field label="동시 요청 수" value={concurrency} onChange={setConcurrency} numeric />
			<Text style={styles.note}>타임아웃을 넘기면 실패로 보고 재시도합니다. 동시 요청 수를 넘는 전달은 자리가 날 때까지 1~5초 미룹니다. 이와 별개로 목적지 한 곳으로는 초당 5건까지만 보냅니다.</Text>

			<Button label={submitLabel} disabled={!valid || pending} onPress={submit} />
		</View>
	);
}

function Field({ label, value, onChange, placeholder, maxLength, numeric }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; maxLength?: number; numeric?: boolean }) {
	return (
		<View style={styles.field}>
			<Text style={styles.label}>{label}</Text>
			<TextInput accessibilityLabel={label} style={styles.input} value={value} onChangeText={onChange} placeholder={placeholder} maxLength={maxLength} keyboardType={numeric ? 'number-pad' : 'default'} autoCapitalize="none" autoCorrect={false} />
		</View>
	);
}

const styles = StyleSheet.create({
	form: { gap: 12 },
	field: { gap: 4 },
	label: { fontWeight: '600' },
	input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#fff' },
	grow: { flex: 1 },
	headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
	start: { flexDirection: 'row' },
	note: { color: '#666', fontSize: 12 },
	warn: { color: '#d33', fontSize: 12 },
	danger: { color: '#d33' },
});
