import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Crown, Eye, Heart, LocateFixed, Mask, Moon, Search, Shield, Sparkles, Star, Target, User, Users, WandSparkles, X, Zap } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type RoleConfigProps = { t: Record<string, string>; onBack: () => void };
type RoleDefinition = { key: string; name: string; team: string; description: string; ability: string; icon: typeof User };

const roles: RoleDefinition[] = [
  { key: 'villager', name: 'القروي', team: 'القرية', description: 'لا يملك قدرة خاصة، لكنه يملك صوته.', ability: 'ناقش واكشف الذئاب', icon: User },
  { key: 'seer', name: 'العرافة', team: 'القرية', description: 'تستكشف هوية لاعب واحد كل ليلة.', ability: 'تكشف انتماء لاعب', icon: Eye },
  { key: 'hunter', name: 'الصياد', team: 'القرية', description: 'يحمل بندقيته حتى بعد موته.', ability: 'يختار لاعباً عند الإقصاء', icon: Target },
  { key: 'witch', name: 'الساحرة', team: 'القرية', description: 'تملك جرعة شفاء وجرعة سم.', ability: 'تنقذ أو تسمم مرة', icon: WandSparkles },
  { key: 'savior', name: 'المنقذ', team: 'القرية', description: 'يحمي لاعباً من هجوم الذئاب.', ability: 'يحمي لاعباً ليلاً', icon: Heart },
  { key: 'guard', name: 'الحارس', team: 'القرية', description: 'يحرس لاعباً كل ليلة.', ability: 'يمنع هجوماً', icon: Shield },
  { key: 'mayor', name: 'العمدة', team: 'القرية', description: 'صوته أقوى عند كشف بطاقته.', ability: 'صوت مؤثر', icon: Crown },
  { key: 'detective', name: 'المحقق', team: 'القرية', description: 'يتتبع آثار فريق الذئاب.', ability: 'يفحص آثاراً ليلية', icon: Search },
  { key: 'investigator', name: 'المستكشف', team: 'القرية', description: 'يقارن بين هويتين في ليلة واحدة.', ability: 'يقارن لاعبين', icon: LocateFixed },
  { key: 'wild_child', name: 'الطفل الجامح', team: 'القرية', description: 'يختار قدوة تؤثر في مصيره.', ability: 'يتحول عند موت القدوة', icon: Star },
  { key: 'madman', name: 'المجنون', team: 'مستقل', description: 'يربح إذا أقنع القرية بإقصائه.', ability: 'هدفه أن يُقصى', icon: Mask },
  { key: 'jester', name: 'المهرج', team: 'مستقل', description: 'يربح إذا أخرجته القرية بالتصويت.', ability: 'الفوز عند التصويت عليه', icon: Sparkles },
  { key: 'wolf', name: 'الذئب', team: 'الذئاب', description: 'يختار ضحية مع بقية الذئاب.', ability: 'هجوم ليلي', icon: Moon },
  { key: 'black_wolf', name: 'الذئب الأسود', team: 'الذئاب', description: 'ذئب قوي يترك أثراً غامضاً.', ability: 'هجوم ليلي متقدم', icon: Zap },
  { key: 'white_wolf', name: 'الذئب الأبيض', team: 'الذئاب', description: 'يظهر كقروي أمام العرافة.', ability: 'تضليل التحقيق', icon: Moon },
  { key: 'werewolf', name: 'المستذئب', team: 'الذئاب', description: 'يخفي هويته بين سكان القرية.', ability: 'هجوم ليلي', icon: Users },
  { key: 'alpha_wolf', name: 'الذئب القائد', team: 'الذئاب', description: 'يقود اختيار ضحية الليل.', ability: 'قرار الذئاب', icon: Crown },
  { key: 'traitor', name: 'الخائن', team: 'الذئاب', description: 'يبدو كقروي حتى لحظة التحول.', ability: 'ينضم للذئاب لاحقاً', icon: X },
  { key: 'thief', name: 'اللص', team: 'مستقل', description: 'يختار بين هويتين مخفيتين.', ability: 'تبديل الدور', icon: LocateFixed },
  { key: 'wizard', name: 'الساحر', team: 'مستقل', description: 'يغير مسار قدرة لاعب مرة واحدة.', ability: 'تعطيل قدرة', icon: WandSparkles },
  { key: 'angel', name: 'الملاك', team: 'مستقل', description: 'يفوز إذا نجا حتى نهاية الجولة الأولى.', ability: 'هدف بقاء خاص', icon: Sparkles },
  { key: 'avenger', name: 'المنتقم', team: 'مستقل', description: 'يختار هدفاً ينتقم منه عند موته.', ability: 'انتقام بعد الموت', icon: Target },
  { key: 'lover', name: 'العاشق', team: 'مستقل', description: 'يرتبط بلاعب واحد ويشاركه المصير.', ability: 'رابطة سرية', icon: Heart },
  { key: 'lone_killer', name: 'القاتل الوحيد', team: 'مستقل', description: 'يسعى للبقاء آخر لاعب على قيد الحياة.', ability: 'قتل ليلي مستقل', icon: LocateFixed },
  { key: 'crow', name: 'الغراب', team: 'مستقل', description: 'يلقي شائعة تزيد ضغط التصويت.', ability: 'علامة اتهام', icon: Moon },
];

export function RoleConfig({ t, onBack }: RoleConfigProps) {
  const roomId = window.localStorage.getItem('active-room-id');
  const [counts, setCounts] = useState<Record<string, number>>(() => Object.fromEntries(roles.map((role) => [role.key, role.key === 'villager' ? 4 : 0])));
  const [isHost, setIsHost] = useState(false);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!roomId) return;
    Promise.all([supabase.auth.getUser(), supabase.from('rooms').select('host_id,role_config').eq('id', roomId).maybeSingle()]).then(([userResult, roomResult]) => {
      setIsHost(userResult.data.user?.id === roomResult.data?.host_id);
      if (roomResult.data?.role_config && Object.keys(roomResult.data.role_config).length > 0) setCounts({ ...counts, ...(roomResult.data.role_config as Record<string, number>) });
    });
  }, [roomId]);

  const total = useMemo(() => Object.values(counts).reduce((sum, count) => sum + count, 0), [counts]);
  const save = async () => {
    if (!roomId || !isHost) return;
    setSaving(true);
    const { error } = await supabase.rpc('update_room_role_config', { p_room_id: roomId, p_role_config: counts });
    setMessage(error ? 'تعذر حفظ توزيع الأدوار.' : 'تم حفظ توزيع الأدوار في الغرفة.');
    setSaving(false);
  };

  return <div className="page-stack"><div className="page-heading"><div className="heading-icon"><Shield size={21} /></div><div><h1>{t.roles}</h1><p>كل دور يغير مصير الليلة</p></div><div className="heading-actions"><button className="outline-button" onClick={onBack}><ArrowRight size={16} /> {t.back}</button></div></div><div className="role-summary"><div><small>إجمالي الأدوار</small><strong>{total}</strong></div><div><small>الذئاب</small><strong>{roles.filter((role) => role.team === 'الذئاب').reduce((sum, role) => sum + counts[role.key], 0)}</strong></div><div><small>القرية</small><strong>{roles.filter((role) => role.team === 'القرية').reduce((sum, role) => sum + counts[role.key], 0)}</strong></div></div><div className="role-config-grid">{roles.map((role) => { const Icon = role.icon; return <article className={`role-config-card ${counts[role.key] === 0 ? 'disabled' : ''}`} key={role.key}><div className="role-config-top"><span className="role-icon"><Icon size={19} /></span><span className="role-team">{role.team}</span></div><h3>{role.name}</h3><p>{role.description}</p><small><Sparkles size={12} /> {role.ability}</small><div className="role-counter"><button disabled={!isHost || counts[role.key] === 0} onClick={() => setCounts({ ...counts, [role.key]: Math.max(0, counts[role.key] - 1) })}>−</button><strong>{counts[role.key]}</strong><button disabled={!isHost} onClick={() => setCounts({ ...counts, [role.key]: counts[role.key] + 1 })}>+</button></div></article>; })}</div>{message && <div className={message.includes('تعذر') ? 'form-error' : 'form-success'}><Check size={15} />{message}</div>}<button className="primary-button full" onClick={save} disabled={!isHost || saving}><Check size={17} /> {saving ? 'جار الحفظ...' : isHost ? 'حفظ توزيع الأدوار' : 'المضيف فقط يستطيع التعديل'}</button></div>;
}
