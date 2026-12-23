import dayjs from 'dayjs';
import 'dayjs/locale/ko';
import relativeTime from 'dayjs/plugin/relativeTime';
import * as clock from './clock';

dayjs.extend(relativeTime);
dayjs.locale('ko');

// 웹 components/Time.tsx와 같은 형식. 목록은 상대("3분 전"), 상세는 절대도 같이
export const fromNow = (iso: string) => dayjs(iso).from(clock.now());
export const formatTime = (iso: string) => dayjs(iso).format('YYYY-MM-DD HH:mm:ss');
