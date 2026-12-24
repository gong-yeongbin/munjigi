import { useState } from 'react';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import type { SignatureConfig, Source, SourceBody } from '@/api/sources';
import { Button } from '@/components/Button';
import { Segmented } from '@/components/Segmented';

// 숫자 칸(허용 오차)만 글자로 들고 있다가 보낼 때 바꾼다
type Draft = Required<Omit<SignatureConfig, 'tolerance_sec'>> & { tolerance: string };

const draftOf = (config: SignatureConfig | null | undefined): Draft => ({
	header: config?.header ?? '',
	encoding: config?.encoding ?? 'hex',
	secret_encoding: config?.secret_encoding ?? 'utf8',
	prefix: config?.prefix ?? '',
	signed_payload: config?.signed_payload ?? '{body}',
	timestamp_header: config?.timestamp_header ?? '',
	tolerance: String(config?.tolerance_sec ?? 300),
	event_id_header: config?.event_id_header ?? '',
});

// 빈 값은 보내지 않는다(백엔드가 모르는 필드·빈 문자열을 거부한다). 웹 SourceForm toBody와 같다
export function toBody(name: string, verify: boolean, secret: string, d: Draft): SourceBody {
	if (!verify) return { name, signing_secret: null, signature_config: null };
	const config: SignatureConfig = { header: d.header.trim(), encoding: d.encoding, secret_encoding: d.secret_encoding, signed_payload: d.signed_payload.trim() || '{body}', tolerance_sec: Number(d.tolerance) };
	if (d.prefix.trim()) config.prefix = d.prefix.trim();
	if (d.timestamp_header.trim()) config.timestamp_header = d.timestamp_header.trim();
	if (d.event_id_header.trim()) config.event_id_header = d.event_id_header.trim();
	return { name, signing_secret: secret, signature_config: config };
}

type Props = { source?: Source; submitLabel: string; pending: boolean; onSubmit: (body: SourceBody) => void };

// 소스 만들기·수정 폼. 서명 검증을 켜면 업체 서명 설정을 적는다. 키는 다시 조회할 수 없어 수정 때도 새로 넣는다
// 허용 오차는 백엔드와 같은 1~3600초(0이면 모든 요청이 시각 범위 밖으로 거부된다)
export function SourceForm({ source, submitLabel, pending, onSubmit }: Props) {
	const [name, setName] = useState(source?.name ?? '');
	const [verify, setVerify] = useState(Boolean(source?.signature_config));
	const [secret, setSecret] = useState('');
	const [draft, setDraft] = useState(() => draftOf(source?.signature_config));
	const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
	const valid = name.trim() !== '' && (!verify || (secret.trim() !== '' && draft.header.trim() !== '' && /^\d+$/.test(draft.tolerance) && Number(draft.tolerance) >= 1 && Number(draft.tolerance) <= 3600));

	return (
		<View style={styles.form}>
			<Field label="이름" value={name} onChange={setName} placeholder="예: 토스페이먼츠 결제" maxLength={100} />
			<View style={styles.switchRow}>
				<Text style={styles.label}>업체 서명을 검증한다</Text>
				<Switch accessibilityLabel="업체 서명을 검증한다" value={verify} onValueChange={setVerify} />
			</View>
			{!verify && <Text style={styles.muted}>끄면 이 주소로 오는 요청을 전부 받습니다. 토스 결제·포트원 V1처럼 서명이 없는 업체는 끄세요.</Text>}
			{verify && (
				<View style={styles.box}>
					<Field label="서명 키" hint={source ? '(저장된 키는 볼 수 없어 다시 넣습니다)' : '(저장하면 다시 볼 수 없습니다)'} value={secret} onChange={setSecret} placeholder="업체가 발급한 키" maxLength={500} />
					<Field label="서명 헤더" value={draft.header} onChange={(header) => set({ header })} placeholder="x-hub-signature-256" />
					<Field label="서명 앞 문자열" value={draft.prefix} onChange={(prefix) => set({ prefix })} placeholder="sha256=" maxLength={32} />
					<Text style={styles.label}>서명 인코딩</Text>
					<Segmented options={(['hex', 'base64'] as const).map((v) => ({ value: v, label: v }))} value={draft.encoding} onChange={(encoding) => set({ encoding })} />
					<Text style={styles.label}>키 인코딩</Text>
					<Segmented options={(['utf8', 'base64'] as const).map((v) => ({ value: v, label: v }))} value={draft.secret_encoding} onChange={(secret_encoding) => set({ secret_encoding })} />
					<Field label="서명 대상" value={draft.signed_payload} onChange={(signed_payload) => set({ signed_payload })} maxLength={300} />
					<Text style={styles.note}>{'{body}는 본문, {header:이름}은 그 헤더 값. 예: {header:webhook-id}.{header:webhook-timestamp}.{body}'}</Text>
					<Field label="시각 헤더" value={draft.timestamp_header} onChange={(timestamp_header) => set({ timestamp_header })} placeholder="비우면 검사 안 함" />
					<Field label="허용 오차(초)" value={draft.tolerance} onChange={(tolerance) => set({ tolerance })} numeric />
					<Field label="이벤트 ID 헤더" value={draft.event_id_header} onChange={(event_id_header) => set({ event_id_header })} placeholder="비우면 요청 내용의 해시로 중복을 가립니다" />
				</View>
			)}
			<Button label={submitLabel} disabled={!valid || pending} onPress={() => onSubmit(toBody(name.trim(), verify, secret.trim(), draft))} />
		</View>
	);
}

function Field({ label, hint, value, onChange, placeholder, maxLength, numeric }: { label: string; hint?: string; value: string; onChange: (v: string) => void; placeholder?: string; maxLength?: number; numeric?: boolean }) {
	return (
		<View style={styles.field}>
			<Text style={styles.label}>
				{label}
				{hint && <Text style={styles.hint}> {hint}</Text>}
			</Text>
			<TextInput accessibilityLabel={label} style={styles.input} value={value} onChangeText={onChange} placeholder={placeholder} maxLength={maxLength} keyboardType={numeric ? 'number-pad' : 'default'} autoCapitalize="none" autoCorrect={false} />
		</View>
	);
}

const styles = StyleSheet.create({
	form: { gap: 12 },
	field: { gap: 4 },
	label: { fontWeight: '600' },
	hint: { fontWeight: '400', color: '#666' },
	input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#fff' },
	switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
	box: { backgroundColor: '#f4f4f4', borderRadius: 8, padding: 12, gap: 8 },
	muted: { color: '#666' },
	note: { color: '#666', fontSize: 12 },
});
