import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { errorMessage } from '@/api/client';
import { deleteMe, getMe } from '@/api/users';
import { revokeGoogle } from '@/auth/google';
import { clearToken } from '@/auth/token';
import { formatTime } from '@/components/Time';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

// 내부 값은 free, 화면에는 Starter
const PLAN_LABEL = { free: 'Starter', pro: 'Pro', business: 'Business' } as const;

// 로그인한 내 계정. 구글에서 받은 이름·이메일이라 여기서 바꾸지 않는다. 플랜은 user에 붙는다
export function MePage() {
	const navigate = useNavigate();
	const client = useQueryClient();
	const me = useQuery({ queryKey: ['me'], queryFn: getMe });
	const [confirming, setConfirming] = useState(false);
	const [typed, setTyped] = useState('');
	const logout = () => {
		clearToken();
		void navigate('/login', { replace: true });
	};
	// 탈퇴. 서버에서 지운 뒤 구글 쪽 연결도 끊고(실패해도 무시) 로그아웃해 랜딩으로 간다
	const remove = useMutation({
		mutationFn: deleteMe,
		onSuccess: async () => {
			await revokeGoogle((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || undefined, me.data!.email);
			clearToken();
			client.clear();
			toast.success('계정을 삭제했습니다.');
			void navigate('/', { replace: true });
		},
		onError: (error) => toast.error(errorMessage(error)),
	});
	const close = () => {
		setConfirming(false);
		setTyped('');
	};

	return (
		<div className="max-w-[560px]">
			<h1 className="pt-3 text-[26px] font-medium tracking-tight">내 정보</h1>
			{me.isError && <p className="mt-4 text-destructive">{errorMessage(me.error)}</p>}
			{me.data && (
				<dl className="mt-6 grid grid-cols-[100px_1fr] gap-x-3 gap-y-3 rounded-lg bg-card p-5 text-sm">
					<dt className="text-muted-foreground">이름</dt>
					<dd>{me.data.name}</dd>
					<dt className="text-muted-foreground">이메일</dt>
					<dd>{me.data.email}</dd>
					<dt className="text-muted-foreground">플랜</dt>
					<dd>{PLAN_LABEL[me.data.plan]}</dd>
					<dt className="text-muted-foreground">가입</dt>
					<dd>{formatTime(me.data.created_at)}</dd>
				</dl>
			)}
			<Button type="button" variant="outline" size="sm" className="mt-4" onClick={logout}>
				로그아웃
			</Button>

			{me.data && (
				<section className="mt-8 rounded-lg bg-card p-5">
					<h2 className="text-sm font-semibold">계정 삭제</h2>
					<p className="mt-1 text-sm text-muted-foreground">계정과 모든 프로젝트(소스·목적지·연결·이벤트·전달 기록)가 바로 지워지고 되돌릴 수 없습니다.</p>
					<Button type="button" size="sm" variant="destructive" className="mt-3" disabled={remove.isPending} onClick={() => setConfirming(true)}>
						계정 삭제
					</Button>
				</section>
			)}

			<AlertDialog open={confirming} onOpenChange={(o) => !o && close()}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle className="font-sans">계정을 삭제할까요?</AlertDialogTitle>
						<AlertDialogDescription>모든 프로젝트와 기록이 지워집니다. 되돌릴 수 없습니다. 확인하려면 이메일을 입력하세요.</AlertDialogDescription>
					</AlertDialogHeader>
					<Input aria-label="이메일 확인" placeholder={me.data?.email} value={typed} onChange={(e) => setTyped(e.target.value)} />
					<AlertDialogFooter>
						<AlertDialogCancel>그대로 두기</AlertDialogCancel>
						<Button
							type="button"
							variant="destructive"
							disabled={typed.trim() !== me.data?.email}
							onClick={() => {
								close();
								remove.mutate();
							}}
						>
							삭제
						</Button>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
