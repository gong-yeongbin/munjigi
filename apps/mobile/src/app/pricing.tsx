import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FAQ, INCLUDED, PLANS } from '@/features/pricing/pricing';

// 요금. 플랜별 가격과 한도만 보여 준다. 결제·플랜 변경 버튼과 웹 결제 링크는 두지 않는다(ADR 0009, App Store 심사 지침 3.1).
// 더보기·사용량에서 연다. 로그인 전에도 주소로 열 수 있게 보호 그룹 밖 루트 스택에 둔다
export default function Pricing() {
	const [open, setOpen] = useState<number | null>(0);
	return (
		<ScrollView contentContainerStyle={styles.container}>
			<Text style={styles.muted}>월 요금에 포함된 전달 건수를 넘으면 사용한 만큼만 추가로 과금됩니다.</Text>
			{PLANS.map((plan) => (
				<View key={plan.name} testID={`plan-${plan.name}`} style={styles.card}>
					<Text style={styles.muted}>{plan.name}</Text>
					<Text style={styles.price}>
						{plan.price}
						<Text style={styles.muted}> / 월</Text>
					</Text>
					{plan.rows.map((row) => (
						<Text key={row}>{row}</Text>
					))}
					{plan.soon && <Text style={styles.soon}>준비 중</Text>}
				</View>
			))}
			<View testID="included" style={styles.card}>
				<Text style={styles.muted}>모든 플랜 공통</Text>
				{INCLUDED.map((item) => (
					<Text key={item}>✓ {item}</Text>
				))}
			</View>

			<Text style={styles.heading}>자주 묻는 질문</Text>
			{/* 하나만 열리고 같은 질문을 다시 누르면 닫힌다. 첫 질문은 열어 둔다 */}
			{FAQ.map((item, i) => {
				const expanded = open === i;
				return (
					<View key={item.q} style={styles.card}>
						<Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setOpen(expanded ? null : i)}>
							<Text style={styles.strong}>{item.q}</Text>
						</Pressable>
						{expanded && <Text style={styles.muted}>{item.a}</Text>}
					</View>
				);
			})}
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	container: { padding: 16, gap: 12 },
	card: { backgroundColor: '#f4f4f4', borderRadius: 8, padding: 16, gap: 6 },
	price: { fontSize: 28, fontWeight: '700' },
	soon: { marginTop: 8, color: '#666', fontWeight: '600' },
	heading: { fontSize: 20, fontWeight: '700', marginTop: 16 },
	strong: { fontWeight: '600' },
	muted: { color: '#666' },
});
