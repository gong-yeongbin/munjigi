// 기간 경계(기기 시간 0시)가 실행 환경마다 달라지지 않게 시간대를 고정한다.
// jest.setup.ts(setupFilesAfterEnv)에서 바꾸면 테스트 샌드박스의 process.env만 바뀌어 Date에 닿지 않는다.
// globalSetup은 워커를 띄우기 전 부모 프로세스에서 돌아 워커가 이 값을 물려받는다(CI 러너는 UTC)
module.exports = () => {
	process.env.TZ = 'Asia/Seoul';
};
