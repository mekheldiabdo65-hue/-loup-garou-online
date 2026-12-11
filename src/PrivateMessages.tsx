import { FormEvent, useEffect, useState } from 'react';
import { ArrowLeft, Check, MessageCircle, RefreshCw, Search, Send, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Profile = { id: string; username: string; avatar_url: string | null; level?: number };
type Conversation = { id: string; updated_at: string; member: Profile; last_read_at: string };
type Message = { id: string; conversation_id: string; sender_id: string; message: string; created_at: string };

export function PrivateMessages({ t, profile }: { t: Record<string, string>; profile: Profile | null }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selected, setSelected] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const loadConversations = async (currentUserId: string) => {
    const { data } = await supabase.from('conversation_members').select('conversation_id,last_read_at,conversations(id,updated_at)').eq('user_id', currentUserId).order('last_read_at', { ascending: false });
    const rows = (data || []) as unknown as { conversation_id: string; last_read_at: string; conversations: { id: string; updated_at: string } }[];
    const result: Conversation[] = [];
    for (const row of rows) {
      const { data: participants } = await supabase.from('conversation_members').select('user_id,profiles(id,username,avatar_url,level)').eq('conversation_id', row.conversation_id).neq('user_id', currentUserId).maybeSingle();
      if (participants?.profiles) result.push({ id: row.conversation_id, updated_at: row.conversations.updated_at, member: participants.profiles as unknown as Profile, last_read_at: row.last_read_at });
    }
    setConversations(result);
  };

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) return;
      setUserId(data.user.id);
      loadConversations(data.user.id);
      supabase.from('profiles').select('id,username,avatar_url,level').neq('id', data.user.id).limit(50).then(({ data: playerData }) => setProfiles((playerData || []) as Profile[]));
    });
  }, []);

  useEffect(() => {
    if (!selected || !userId) return;
    const loadMessages = async () => { const { data } = await supabase.from('private_messages').select('*').eq('conversation_id', selected.id).order('created_at', { ascending: true }); setMessages((data || []) as Message[]); await supabase.rpc('mark_conversation_read', { p_conversation_id: selected.id }); };
    loadMessages();
    const channel = supabase.channel(`private-messages-${selected.id}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'private_messages', filter: `conversation_id=eq.${selected.id}` }, loadMessages).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [selected?.id, userId]);

  const openConversation = async (friendId: string) => {
    setBusy(true);
    const { data, error } = await supabase.rpc('open_conversation', { p_friend_id: friendId });
    if (error || !data) setNotice('يمكنك مراسلة الأصدقاء المقبولين فقط.');
    else { const friend = profiles.find((item) => item.id === friendId); if (friend) setSelected({ id: data as string, updated_at: new Date().toISOString(), member: friend, last_read_at: new Date().toISOString() }); if (userId) await loadConversations(userId); }
    setBusy(false);
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || !text.trim()) return;
    setBusy(true);
    const { error } = await supabase.rpc('send_private_message', { p_conversation_id: selected.id, p_message: text.trim() });
    if (error) setNotice('تعذر إرسال الرسالة.'); else setText('');
    setBusy(false);
  };

  const visibleProfiles = profiles.filter((item) => item.username.toLowerCase().includes(query.toLowerCase()));
  return <div className="page-stack"><div className="page-heading"><div className="heading-icon"><MessageCircle size={21} /></div><div><h1>الرسائل</h1><p>محادثاتك الخاصة مع أصدقائك</p></div></div><div className="messages-layout"><aside className="conversation-list"><div className="search-box"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث عن لاعب" /></div><div className="conversation-section"><div className="card-label"><span>المحادثات</span><small>{conversations.length}</small></div>{conversations.length === 0 ? <div className="small-empty"><MessageCircle size={20} /><span>لا توجد محادثات بعد</span></div> : conversations.map((conversation) => <button className={`conversation-row ${selected?.id === conversation.id ? 'active' : ''}`} key={conversation.id} onClick={() => setSelected(conversation)}><Avatar profile={conversation.member} /><span><strong>{conversation.member.username}</strong><small>Lv. {conversation.member.level || 1}</small></span><ArrowLeft size={14} /></button>)}</div><div className="conversation-section"><div className="card-label"><span><Users size={14} /> ابدأ محادثة</span></div>{visibleProfiles.slice(0, 8).map((item) => <button className="conversation-row" key={item.id} onClick={() => openConversation(item.id)}><Avatar profile={item} /><span><strong>{item.username}</strong><small>إرسال رسالة</small></span><Send size={14} /></button>)}</div></aside><section className="private-chat"><div className="private-chat-head">{selected ? <><Avatar profile={selected.member} /><div><strong>{selected.member.username}</strong><small>محادثة خاصة</small></div></> : <><MessageCircle size={22} /><div><strong>اختر محادثة</strong><small>ابدأ الحديث مع صديق</small></div></>} </div>{selected ? <><div className="private-messages">{messages.length === 0 ? <div className="small-empty"><MessageCircle size={24} /><span>لا توجد رسائل. اكتب أول رسالة.</span></div> : messages.map((message) => <div className={`private-message ${message.sender_id === userId ? 'own' : ''}`} key={message.id}><p>{message.message}</p><small>{new Date(message.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></div>)}</div><form className="private-compose" onSubmit={send}><input value={text} onChange={(event) => setText(event.target.value)} placeholder={t.messagePlaceholder || 'اكتب رسالتك...'} /><button className="primary-button compact" disabled={busy}><Send size={15} /></button></form></> : <div className="private-empty"><MessageCircle size={36} /><strong>رسائلك الخاصة</strong><p>اختر صديقاً من القائمة لبدء محادثة مشفرة الوصول.</p></div>}</section></div>{notice && <div className="form-error"><Check size={15} />{notice}</div>}</div>;
}

function Avatar({ profile }: { profile: Profile }) { return profile.avatar_url ? <img className="avatar avatar-small avatar-image" src={profile.avatar_url} alt={profile.username} /> : <span className="avatar avatar-small">{profile.username.slice(0, 1).toUpperCase()}</span>; }
