import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock3,
  Copy,
  Eye,
  KeyRound,
  LogOut,
  MessageCircle,
  Moon,
  RefreshCw,
  Settings,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  User,
  Users,
  WandSparkles,
  Zap,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Translations = Record<string, string>;
type GameAction = 'wolf_attack' | 'seer_investigate' | 'witch_heal' | 'witch_poison' | 'protect' | 'vote';
type GamePlayer = { user_id: string; username: string; alive: boolean; eliminated_round: number | null; role: string | null; team: string | null };
type GameState = {
  session: { id: string; room_id: string; host_id: string; phase: 'night' | 'day_discussion' | 'day_voting' | 'finished'; round: number; phase_deadline_at: string; remaining_seconds: number; winner_team: string | null; last_event: { type?: string; deaths?: { user_id: string; username: string; revealed: string | null }[]; eliminated_user_id?: string | null; tie?: boolean } };
  players: GamePlayer[];
  own_role: string;
  own_team: string;
  can_heal: boolean;
  can_poison: boolean;
  own_actions: string[];
  seer_results: { target_user_id: string; observed_team: string; observed_role: string | null }[];
};
type Room = { id: string; code: string; name: string; host_id: string; capacity: number; status: string };
type RoomMember = { user_id: string; is_ready: boolean; profiles: { username: string; level: number } | null };

export function GameEngine({ t, onBack, onChat, onRoles }: { t: Translations; onBack: () => void; onChat: () => void; onRoles: () => void }) {
  const [roomId] = useState(() => window.localStorage.getItem('active-room-id'));
  const [userId, setUserId] = useState<string | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [game, setGame] = useState<GameState | null>(null);
  const [selectedTarget, setSelectedTarget] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [remaining, setRemaining] = useState(0);

  const isHost = Boolean(userId && room?.host_id === userId);
  const currentMember = members.find((member) => member.user_id === userId);
  const aliveTargets = useMemo(() => game?.players.filter((player) => player.alive && player.user_id !== userId) || [], [game?.players, userId]);
  const roleTargets = useMemo(() => game?.players.filter((player) => player.alive) || [], [game?.players]);

  const loadRoom = async () => {
    if (!roomId) return;
    const [{ data: roomData }, { data: memberData }] = await Promise.all([
      supabase.from('rooms').select('id,code,name,host_id,capacity,status').eq('id', roomId).maybeSingle(),
      supabase.from('room_members').select('user_id,is_ready,profiles(username,level)').eq('room_id', roomId),
    ]);
    setRoom(roomData as Room | null);
    setMembers((memberData || []) as RoomMember[]);
  };

  const loadGame = async (sessionId: string) => {
    const { data, error: stateError } = await supabase.rpc('get_game_state', { p_session_id: sessionId });
    if (stateError) {
      setError('تعذر تحميل حالة المباراة. أعد المحاولة.');
      return;
    }
    setGame(data as GameState);
    setRemaining((data as GameState).session.remaining_seconds);
  };

  const findActiveGame = async () => {
    if (!roomId) return;
    const { data } = await supabase.from('game_sessions').select('id,phase').eq('room_id', roomId).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (data?.id) await loadGame(data.id);
  };

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id || null));
    loadRoom();
    findActiveGame();
    if (!roomId) return;
    const channel = supabase.channel(`live-room-${roomId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${roomId}` }, loadRoom)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_sessions', filter: `room_id=eq.${roomId}` }, findActiveGame)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [roomId]);

  useEffect(() => {
    if (!game || game.session.phase === 'finished') return;
    const interval = window.setInterval(async () => {
      setRemaining((current) => Math.max(0, current - 1));
      await advanceGame(false);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [game?.session.id, game?.session.phase]);

  const advanceGame = async (showBusy = true) => {
    if (!game) return;
    if (showBusy) setBusy(true);
    const { data, error: advanceError } = await supabase.rpc('advance_game', { p_session_id: game.session.id });
    if (advanceError) setError('تعذر تحديث المرحلة. أعد المحاولة.');
    if (data) { setGame(data as GameState); setRemaining((data as GameState).session.remaining_seconds); }
    if (showBusy) setBusy(false);
  };

  const startGame = async () => {
    if (!roomId) return;
    setBusy(true);
    setError('');
    const { data, error: startError } = await supabase.rpc('start_game', { p_room_id: roomId });
    if (startError) setError('لا يمكن بدء المباراة الآن. تأكد من جاهزية اللاعبين.');
    if (data) { setGame(data as GameState); setRemaining((data as GameState).session.remaining_seconds); }
    setBusy(false);
  };

  const toggleReady = async () => {
    if (!roomId || !userId || !currentMember) return;
    setBusy(true);
    const { error: readyError } = await supabase.from('room_members').update({ is_ready: !currentMember.is_ready }).eq('room_id', roomId).eq('user_id', userId);
    if (readyError) setError('تعذر حفظ جاهزيتك.');
    await loadRoom();
    setBusy(false);
  };

  const submitAction = async (action: GameAction) => {
    if (!game || !selectedTarget) return setError('اختر لاعباً أولاً.');
    setBusy(true);
    setError('');
    const { data, error: actionError } = await supabase.rpc('submit_game_action', { p_session_id: game.session.id, p_action_type: action, p_target_user_id: selectedTarget });
    if (actionError) setError(actionError.code === '23505' ? 'لقد أرسلت هذا الفعل بالفعل.' : 'هذا الفعل غير مسموح الآن.');
    if (data?.private_result?.observed_team) setNotice(data.private_result.observed_team === 'villagers' ? 'نتيجة التحقيق: يظهر كأحد أهل القرية.' : 'نتيجة التحقيق: ينتمي إلى الذئاب.');
    if (!actionError) { setSelectedTarget(''); await loadGame(game.session.id); await advanceGame(false); }
    setBusy(false);
  };

  const replay = async () => {
    if (!game) return;
    setBusy(true);
    const { error: replayError } = await supabase.rpc('replay_game', { p_session_id: game.session.id });
    if (replayError) setError('تعذر إعادة المباراة.');
    else { setGame(null); setNotice('الغرفة جاهزة لمباراة جديدة.'); await loadRoom(); }
    setBusy(false);
  };

  if (!roomId) return <div className="page-stack"><EmptyState icon={Gamepad2Icon} title="الغرفة غير موجودة" text="ارجع إلى الغرف ثم انضم إلى غرفة حقيقية." action={<button className="primary-button" onClick={onBack}><ArrowLeft size={16} /> {t.back}</button>} /></div>;
  if (!room) return <div className="page-stack"><LoadingCard /><button className="outline-button" onClick={loadRoom}><RefreshCw size={16} /> إعادة المحاولة</button></div>;

  if (!game) return <div className="page-stack"><PageHeading icon={Moon} title={room.name} subtitle={`رمز الغرفة • ${room.code}`} actions={<><button className="icon-button" onClick={() => navigator.clipboard?.writeText(room.code)}><Copy size={17} /></button><button className="icon-button" onClick={onBack}><LogOut size={17} /></button></>} /><section className="game-room-card"><div className="room-moon"><Moon size={72} /><span>بانتظار اكتمال القبيلة</span></div><div className="player-slots">{members.map((member) => <PlayerSlot key={member.user_id} name={member.profiles?.username || 'لاعب'} ready={member.is_ready} own={member.user_id === userId} />)}{Array.from({ length: Math.max(0, Math.min(room.capacity, 12) - members.length) }).slice(0, 8).map((_, index) => <PlayerSlot key={`empty-${index}`} name="مكان شاغر" empty />)}</div><div className="room-footer"><span>{members.length} / {room.capacity} لاعب</span><button className={`primary-button ${currentMember?.is_ready ? 'success' : ''}`} onClick={toggleReady} disabled={busy}>{currentMember?.is_ready ? <Check size={17} /> : <Zap size={17} />} {currentMember?.is_ready ? t.ready : 'أعلن جاهزيتك'}</button></div></section><div className="room-bottom-actions"><button className="outline-button" onClick={onChat}><MessageCircle size={16} /> {t.chat}</button><button className="outline-button" onClick={onRoles}><Settings size={16} /> {t.roles}</button>{isHost && <button className="primary-button" onClick={startGame} disabled={busy || members.length < 4}><Swords size={16} /> {t.startGame}</button>}</div>{members.length < 4 && isHost && <div className="form-error">تحتاج الغرفة إلى أربعة لاعبين على الأقل لبدء مباراة حقيقية.</div>}{error && <div className="form-error">{error}</div>}{notice && <div className="form-success">{notice}</div>}</div>;

  const phaseLabel = game.session.phase === 'night' ? 'مرحلة الليل' : game.session.phase === 'day_discussion' ? 'النقاش الصباحي' : game.session.phase === 'day_voting' ? 'مرحلة التصويت' : 'النتيجة';
  const canAct = game.session.phase !== 'finished' && !game.own_actions.some((action) => action === (game.session.phase === 'day_voting' ? 'vote' : getNightAction(game.own_role)));
  const action = game.session.phase === 'day_voting' ? 'vote' : getNightAction(game.own_role);
  const eventDeaths = game.session.last_event.deaths || [];

  return <div className="page-stack"><PageHeading icon={game.session.phase === 'night' ? Moon : game.session.phase === 'finished' ? Trophy : Shield} title={phaseLabel} subtitle={`الجولة ${game.session.round} • ${Math.max(0, remaining)} ثانية`} actions={<><button className="icon-button" onClick={() => advanceGame()}><RefreshCw size={17} /></button><button className="icon-button" onClick={onBack}><LogOut size={17} /></button></>} /><section className="game-status-banner"><div><span className="eyebrow">{room.name} • {room.code}</span><h2>{game.session.phase === 'night' ? 'الليل يخفي الحقيقة' : game.session.phase === 'finished' ? `فاز فريق ${winnerLabel(game.session.winner_team)}` : game.session.phase === 'day_discussion' ? 'تحدثوا قبل أن يحكم التصويت' : 'اختر من تثق به'}</h2><p>{game.session.phase === 'night' ? `دورك: ${roleLabel(game.own_role)}` : game.session.last_event.type === 'morning' ? `${eventDeaths.length} لاعب خرج من الظلام` : 'القرارات تُتحقق على الخادم قبل اعتمادها'}</p></div><div className="phase-orb"><Clock3 size={26} /><strong>{formatRole(game.own_role)}</strong></div></section>{eventDeaths.length > 0 && <div className="event-strip"><Skull size={16} /><span>{eventDeaths.map((death) => death.revealed ? `${death.username} — ${roleLabel(death.revealed)}` : death.username).join('، ')}</span></div>}{game.session.phase === 'finished' ? <FinishedPanel game={game} onReplay={replay} busy={busy} /> : <><section className="list-card"><div className="card-label"><span><Users size={15} /> اللاعبون</span><small>{game.players.filter((player) => player.alive).length} أحياء</small></div><div className="game-player-list">{game.players.map((player) => <button key={player.user_id} className={`game-player ${player.user_id === selectedTarget ? 'selected' : ''} ${!player.alive ? 'dead' : ''}`} onClick={() => canAct && player.alive && (action === 'witch_heal' || player.user_id !== userId) && setSelectedTarget(player.user_id)}><span className="avatar avatar-small">{player.username.slice(0, 1).toUpperCase()}</span><span><strong>{player.username}{player.user_id === userId ? ' (أنت)' : ''}</strong><small>{player.alive ? 'على قيد الحياة' : player.role ? roleLabel(player.role) : 'تم إقصاؤه'}</small></span>{player.user_id === selectedTarget && <Check size={16} />}{!player.alive && <Skull size={15} />}</button>)}</div></section>{game.session.phase === 'day_discussion' ? <ActionNotice icon={MessageCircle} title="وقت النقاش" text="تحدثوا معاً، وسيبدأ التصويت تلقائياً عند انتهاء المؤقت." /> : game.session.phase === 'night' && !action ? <ActionNotice icon={Moon} title="انتظر دورك" text="هذه الليلة لا تتطلب فعلاً من دورك. راقب الأحداث." /> : <ActionPanel game={game} action={action} canAct={canAct} selectedTarget={selectedTarget} busy={busy} onSubmit={submitAction} />}</>}{error && <div className="form-error">{error}</div>}{notice && <div className="form-success">{notice}</div>}<div className="room-bottom-actions"><button className="outline-button" onClick={onChat}><MessageCircle size={16} /> {t.chat}</button><button className="outline-button" onClick={onRoles}><Settings size={16} /> {t.roles}</button></div></div>;
}

function ActionPanel({ game, action, canAct, selectedTarget, busy, onSubmit }: { game: GameState; action: GameAction | null; canAct: boolean; selectedTarget: string; busy: boolean; onSubmit: (action: GameAction) => void }) { const role = game.own_role; const buttonLabel = action === 'wolf_attack' ? 'اختيار ضحية' : action === 'seer_investigate' ? 'كشف الحقيقة' : action === 'witch_heal' ? 'استخدم جرعة الشفاء' : action === 'witch_poison' ? 'استخدم السم' : action === 'protect' ? 'حماية اللاعب' : 'تأكيد التصويت'; return <section className="game-action-panel"><div className="action-panel-heading"><span className="action-icon cyan">{action === 'vote' ? <Trophy size={20} /> : action === 'seer_investigate' ? <Eye size={20} /> : action === 'witch_heal' || action === 'witch_poison' ? <WandSparkles size={20} /> : action === 'protect' ? <Shield size={20} /> : <Swords size={20} />}</span><div><strong>{action === 'vote' ? 'صوّت على لاعب' : `فعل ${roleLabel(role)}`}</strong><small>اختر لاعباً ثم أرسل قرارك للخادم</small></div></div><div className="action-buttons"><button className="primary-button full" disabled={!canAct || !selectedTarget || busy} onClick={() => action && onSubmit(action)}>{busy ? <RefreshCw className="spin" size={16} /> : <Check size={16} />} {buttonLabel}</button>{role === 'witch' && game.can_heal && <button className="outline-button full" disabled={!canAct || !selectedTarget || busy} onClick={() => onSubmit('witch_heal')}><Sparkles size={16} /> شفاء الهدف</button>}{role === 'witch' && game.can_poison && <button className="danger-button full" disabled={!canAct || !selectedTarget || busy} onClick={() => onSubmit('witch_poison')}><Skull size={16} /> تسميم الهدف</button>}</div></section>; }
function ActionNotice({ icon: Icon, title, text }: { icon: typeof MessageCircle; title: string; text: string }) { return <div className="action-notice"><Icon size={21} /><div><strong>{title}</strong><p>{text}</p></div></div>; }
function FinishedPanel({ game, onReplay, busy }: { game: GameState; onReplay: () => void; busy: boolean }) { return <section className="finished-panel"><Trophy size={38} /><h2>انتهت المباراة</h2><p>الفريق الفائز: <strong>{winnerLabel(game.session.winner_team)}</strong></p><div className="result-roles">{game.players.map((player) => <div key={player.user_id}><span className="avatar avatar-small">{player.username.slice(0, 1)}</span><strong>{player.username}</strong><small>{roleLabel(player.role)}</small></div>)}</div><button className="primary-button full" onClick={onReplay} disabled={busy}><RefreshCw size={16} /> لعب مباراة جديدة</button></section>; }
function PlayerSlot({ name, ready, own, empty }: { name: string; ready?: boolean; own?: boolean; empty?: boolean }) { return <div className={`player-slot ${empty ? 'empty' : ''}`}>{empty ? <PlusIcon /> : <span className="avatar avatar-large">{name.slice(0, 1).toUpperCase()}</span>}<strong>{name}{own ? ' (أنت)' : ''}</strong>{!empty && <small className={ready ? '' : 'muted-ready'}><i className={`status-dot ${ready ? 'online-dot' : ''}`} /> {ready ? 'جاهز' : 'ينتظر'}</small>}</div>; }
function LoadingCard() { return <div className="loading-card"><RefreshCw className="spin" size={20} /><span>جارِ تحميل الغرفة...</span></div>; }
function EmptyState({ icon: Icon, title, text, action }: { icon: typeof MessageCircle; title: string; text: string; action?: React.ReactNode }) { return <div className="empty-state"><Icon size={28} /><strong>{title}</strong><p>{text}</p>{action}</div>; }
function PlusIcon() { return <span className="empty-slot-plus">+</span>; }
function Gamepad2Icon() { return <Swords size={28} />; }
function getNightAction(role: string | null): GameAction | null { if (!role) return null; if (['wolf', 'black_wolf', 'white_wolf', 'alpha_wolf', 'werewolf'].includes(role)) return 'wolf_attack'; if (role === 'seer') return 'seer_investigate'; if (role === 'witch') return 'witch_heal'; if (['guard', 'savior'].includes(role)) return 'protect'; return null; }
function roleLabel(role: string | null) { const labels: Record<string, string> = { villager: 'قروي', seer: 'العرافة', hunter: 'الصياد', witch: 'الساحرة', guard: 'الحارس', savior: 'المنقذ', wolf: 'الذئب', black_wolf: 'الذئب الأسود', white_wolf: 'الذئب الأبيض', alpha_wolf: 'الذئب القائد', werewolf: 'المستذئب', lone_killer: 'القاتل الوحيد', jester: 'المهرج' }; return role ? labels[role] || role : 'مخفي'; }
function formatRole(role: string | null) { return role === 'seer' ? 'SEER' : role === 'witch' ? 'WITCH' : role === 'wolf' ? 'WOLF' : 'LOUP-GAROU'; }
function winnerLabel(team: string | null) { return team === 'wolves' ? 'الذئاب' : team === 'lone_killer' ? 'القاتل الوحيد' : team === 'jester' ? 'المهرج' : 'القرية'; }
