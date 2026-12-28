import { StyleSheet, Text } from 'react-native';

// 보존 기간이 지난 카드 앞에 한 번 넣는 구분선. 목록이 id 내림차순이라 만료된 카드는 아래쪽에 이어서 나온다
export function ExpiredDivider({ children }: { children: string }) {
	return <Text style={styles.divider}>{children}</Text>;
}

// 만료 구간이 시작되는 카드인가(바로 위 카드는 만료되지 않았다)
export const startsExpired = (item: { expired: boolean }, prev: { expired: boolean } | undefined): boolean => item.expired && !prev?.expired;

const styles = StyleSheet.create({
	divider: { color: '#999', fontSize: 12, textAlign: 'center', marginVertical: 8 },
});
