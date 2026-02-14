
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Login from './components/Login';
import { User, Message, Conversation } from './types';
import * as fb from './services/firebase';

const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvoId, setActiveConvoId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [isLoggingIn, setIsLoggingIn] = useState(true);
  const [searchUsername, setSearchUsername] = useState('');
  const [inputText, setInputText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lastViewedTimes, setLastViewedTimes] = useState<Record<string, number>>(() => {
    const saved = localStorage.getItem('egg_chat_last_viewed');
    return saved ? JSON.parse(saved) : {};
  });
  const scrollRef = useRef<HTMLDivElement>(null);

  const getAvatarColor = (name: string) => {
    const colors = [
      'bg-red-500', 'bg-blue-500', 'bg-green-500', 'bg-yellow-500', 
      'bg-purple-500', 'bg-pink-500', 'bg-indigo-500', 'bg-teal-500'
    ];
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
  };

  const Avatar = ({ username, size = 'md', status }: { username: string; size?: 'sm' | 'md' | 'lg'; status?: string }) => {
    const dimensions = {
      sm: 'w-8 h-8 text-xs',
      md: 'w-10 h-10 text-sm',
      lg: 'w-12 h-12 text-base'
    };
    const initial = username.charAt(0).toUpperCase();
    const bgColor = getAvatarColor(username);

    const statusColors = {
      online: 'bg-green-500',
      idle: 'bg-amber-500',
      offline: 'bg-slate-300'
    };

    return (
      <div className="relative flex-shrink-0">
        <div className={`${dimensions[size]} ${bgColor} rounded-full flex items-center justify-center text-white font-bold border border-white/10 shadow-sm`}>
          {initial}
        </div>
        {status && (
          <div className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white ${statusColors[status as keyof typeof statusColors] || 'bg-slate-300'}`}></div>
        )}
      </div>
    );
  };

  // Persist Last Viewed Times
  useEffect(() => {
    localStorage.setItem('egg_chat_last_viewed', JSON.stringify(lastViewedTimes));
  }, [lastViewedTimes]);

  // Tab Title Flashing logic
  useEffect(() => {
    const hasUnread = conversations.some(c => {
      const isOthersTurn = (c as any).lastSenderId && (c as any).lastSenderId !== currentUser?.id;
      const isUnviewed = c.updatedAt > (lastViewedTimes[c.id] || 0);
      return isOthersTurn && isUnviewed;
    });

    if (!hasUnread) {
      document.title = "Egg Chat";
      return;
    }

    let isNotification = false;
    const interval = setInterval(() => {
      document.title = isNotification ? "Notification!" : "Egg Chat";
      isNotification = !isNotification;
    }, 1000);

    return () => {
      clearInterval(interval);
      document.title = "Egg Chat";
    };
  }, [conversations, lastViewedTimes, currentUser]);

  useEffect(() => {
    const saved = localStorage.getItem('egg_chat_user');
    if (saved) {
      const u = JSON.parse(saved);
      setCurrentUser(u);
      fb.upsertUser({ ...u, status: 'online' });
      setIsLoggingIn(false);
    }
  }, []);

  // Status Tracking: Online/Idle/Offline
  useEffect(() => {
    if (!currentUser) return;

    const setStatus = (status: 'online' | 'offline' | 'idle') => {
      fb.updateUserStatus(currentUser.id, status);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setStatus('online');
        // Update last viewed for current active convo if tab becomes visible
        if (activeConvoId) {
          setLastViewedTimes(prev => ({ ...prev, [activeConvoId]: Date.now() }));
        }
      } else {
        setStatus('idle');
      }
    };

    const handleBeforeUnload = () => {
      setStatus('offline');
    };

    setStatus('online');

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      handleBeforeUnload();
    };
  }, [currentUser, activeConvoId]);

  useEffect(() => {
    if (!currentUser) return;
    const unsubConv = fb.subscribeToConversations(currentUser.id, setConversations);
    const unsubUsers = fb.subscribeToUsers(setUsers);
    return () => { unsubConv(); unsubUsers(); };
  }, [currentUser]);

  useEffect(() => {
    if (!activeConvoId) return;
    const unsub = fb.subscribeToMessages(activeConvoId, setMessages);
    // When switching or receiving message while active, update last viewed
    setLastViewedTimes(prev => ({ ...prev, [activeConvoId]: Date.now() }));
    return () => unsub();
  }, [activeConvoId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
    // If messages update and we are active, update last viewed
    if (activeConvoId && document.visibilityState === 'visible') {
       setLastViewedTimes(prev => ({ ...prev, [activeConvoId]: Date.now() }));
    }
  }, [messages, activeConvoId]);

  const handleLogin = async (username: string, password: string, isCreate: boolean) => {
    setError(null);
    try {
      if (isCreate) {
        if (await fb.isUsernameTaken(username)) {
          setError("Username taken.");
          return;
        }
        const u: User = { 
          id: fb.generateId(), 
          username, 
          password, 
          avatar: '',
          status: 'online' 
        };
        await fb.upsertUser(u);
        setCurrentUser(u);
        localStorage.setItem('egg_chat_user', JSON.stringify(u));
        setIsLoggingIn(false);
      } else {
        const u = await fb.verifyUser(username, password);
        if (!u) {
          setError("Invalid username or password.");
          return;
        }
        setCurrentUser(u);
        localStorage.setItem('egg_chat_user', JSON.stringify(u));
        setIsLoggingIn(false);
      }
    } catch (err) {
      setError("An error occurred. Try again.");
    }
  };

  const handleLogout = async () => {
    if (currentUser) {
      await fb.updateUserStatus(currentUser.id, 'offline');
    }
    localStorage.removeItem('egg_chat_user');
    setCurrentUser(null);
    setIsLoggingIn(true);
    setActiveConvoId(null);
    setConversations([]);
    setMessages([]);
    setError(null);
  };

  const startNewChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !searchUsername.trim()) return;
    const target = await fb.getUserByUsername(searchUsername.trim());
    if (!target) {
      alert("User not found");
      return;
    }
    if (target.id === currentUser.id) {
      alert("Can't chat with yourself");
      return;
    }
    const id = await fb.createConversation(currentUser.id, target.id);
    setActiveConvoId(id);
    setSearchUsername('');
  };

  const handleDeleteConvo = async () => {
    if (!activeConvoId) return;
    if (confirm("Are you sure you want to delete this conversation? This will clear all messages for both participants.")) {
      await fb.deleteConversation(activeConvoId);
      setActiveConvoId(null);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConvoId || !currentUser || !inputText.trim()) return;
    await fb.sendMessage(activeConvoId, currentUser.id, inputText);
    setInputText('');
  };

  const formatTime = (ts: number) => {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    }).format(new Date(ts));
  };

  if (isLoggingIn) return <Login onLogin={handleLogin} externalError={error} />;

  const activeConvo = conversations.find(c => c.id === activeConvoId);
  const otherParticipantId = activeConvo?.participants.find(p => p !== currentUser?.id);
  const otherUser = users.find(u => u.id === otherParticipantId);

  return (
    <div className="flex h-screen bg-[#fcfaf2] text-slate-900 overflow-hidden">
      <div className="w-80 border-r border-slate-200 bg-white flex flex-col shadow-sm">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-10 bg-amber-400 rounded-[50%_50%_50%_50%_/_60%_60%_40%_40%] flex items-center justify-center border-2 border-white shadow-sm">
              <div className="w-2 h-2 bg-white rounded-full"></div>
            </div>
            <h1 className="font-black text-xl text-slate-800 tracking-tight">Egg Chat</h1>
          </div>
          <button 
            onClick={handleLogout}
            className="text-xs font-semibold text-slate-400 hover:text-red-500 transition-colors flex items-center gap-1 p-1 hover:bg-red-50 rounded"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
            Logout
          </button>
        </div>

        <div className="p-4">
          <form onSubmit={startNewChat} className="relative">
            <input 
              type="text"
              placeholder="Hatch a chat with @username..."
              className="w-full bg-slate-100 rounded-2xl py-2.5 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 transition-all border border-transparent focus:border-amber-100"
              value={searchUsername}
              onChange={e => setSearchUsername(e.target.value)}
            />
          </form>
        </div>

        <div className="flex-1 overflow-y-auto">
          {conversations.length === 0 && (
            <div className="p-8 text-center text-slate-400 text-sm">
              No eggs in your basket. Search for a friend!
            </div>
          )}
          {conversations.map(c => {
            const pId = c.participants.find(id => id !== currentUser?.id);
            const user = users.find(u => u.id === pId);
            const isUnread = c.updatedAt > (lastViewedTimes[c.id] || 0) && (c as any).lastSenderId !== currentUser?.id;
            
            return (
              <button
                key={c.id}
                onClick={() => setActiveConvoId(c.id)}
                className={`w-full flex items-center p-4 gap-3 hover:bg-amber-50/30 transition-all border-l-4 ${activeConvoId === c.id ? 'bg-amber-50 border-amber-400' : 'border-transparent'}`}
              >
                <Avatar username={user?.username || '?'} size="lg" status={user?.status} />
                <div className="flex-1 text-left overflow-hidden">
                  <div className="flex justify-between items-center mb-0.5">
                    <span className={`text-sm truncate ${isUnread ? 'font-black text-slate-900' : 'font-bold text-slate-700'}`}>{user?.username || 'Loading...'}</span>
                    {isUnread && (
                      <div className="w-2.5 h-2.5 bg-amber-500 rounded-full flex-shrink-0 ml-2"></div>
                    )}
                    {c.status === 'pending' && c.initiatorId !== currentUser?.id && !isUnread && (
                      <span className="text-[10px] bg-amber-500 text-white px-2 py-0.5 rounded-full font-bold flex-shrink-0 animate-pulse">Request</span>
                    )}
                  </div>
                  <p className={`text-xs truncate ${isUnread ? 'font-bold text-slate-800' : c.lastMessage ? 'text-slate-500' : 'text-slate-400 italic'}`}>
                    {c.lastMessage || 'No messages yet'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="p-4 border-t border-slate-100 bg-amber-50/20 flex items-center gap-3">
          <Avatar username={currentUser?.username || ''} size="sm" status="online" />
          <div className="flex-1 overflow-hidden">
             <p className="text-xs font-bold truncate text-slate-700">{currentUser?.username}</p>
             <p className="text-[10px] text-green-500 font-semibold uppercase tracking-wider">Active Now</p>
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col bg-white overflow-hidden">
        {activeConvoId ? (
          <>
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-white/80 backdrop-blur-md z-10 shadow-sm">
              <div className="flex items-center gap-3">
                <Avatar username={otherUser?.username || '?'} size="md" status={otherUser?.status} />
                <div>
                  <h2 className="font-bold text-slate-800">{otherUser?.username}</h2>
                  <div className="flex items-center gap-1.5">
                    <div className={`w-2 h-2 rounded-full ${otherUser?.status === 'online' ? 'bg-green-500' : otherUser?.status === 'idle' ? 'bg-amber-500' : 'bg-slate-300'}`}></div>
                    <p className="text-[10px] text-slate-400 font-medium capitalize">{otherUser?.status || 'offline'}</p>
                  </div>
                </div>
              </div>
              <button 
                onClick={handleDeleteConvo}
                className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all"
                title="Delete Chat"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
              </button>
            </div>

            <div ref={scrollRef} className="flex-1 overflow-y-auto p-6 space-y-4 bg-amber-50/5">
              {activeConvo?.status === 'pending' && activeConvo.initiatorId !== currentUser?.id ? (
                <div className="bg-white p-8 rounded-3xl text-center shadow-xl shadow-amber-100/50 border border-amber-100 max-w-sm mx-auto my-12 animate-in fade-in zoom-in duration-300">
                  <div className="w-16 h-20 bg-amber-50 text-amber-600 rounded-[50%_50%_50%_50%_/_60%_60%_40%_40%] flex items-center justify-center mx-auto mb-4 border-2 border-amber-200 shadow-inner">
                    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                  </div>
                  <p className="text-sm font-semibold text-slate-700 mb-6">{otherUser?.username} wants to chat!</p>
                  <button 
                    onClick={() => fb.acceptConversation(activeConvoId)}
                    className="w-full bg-amber-400 text-white px-6 py-3 rounded-2xl font-bold hover:bg-amber-500 transition-all shadow-lg shadow-amber-100 active:scale-95"
                  >
                    Accept Request
                  </button>
                </div>
              ) : activeConvo?.status === 'pending' && activeConvo.initiatorId === currentUser?.id ? (
                <div className="flex flex-col items-center justify-center text-center py-12 px-6">
                   <div className="w-20 h-24 bg-amber-50/50 rounded-[50%_50%_50%_50%_/_60%_60%_40%_40%] flex items-center justify-center text-amber-200 mb-4 animate-pulse border-2 border-amber-100">
                      <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>
                   </div>
                   <h3 className="text-amber-600/60 font-medium">Request Hatched</h3>
                   <p className="text-slate-400 text-xs mt-1 max-w-[200px]">Waiting for {otherUser?.username} to accept your chat request.</p>
                </div>
              ) : (
                messages.map(m => (
                  <div key={m.id} className={`flex flex-col ${m.senderId === currentUser?.id ? 'items-end' : 'items-start'}`}>
                    <div className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-sm shadow-sm relative group ${
                      m.senderId === currentUser?.id 
                        ? 'bg-amber-400 text-white rounded-tr-none' 
                        : 'bg-white border border-slate-100 text-slate-700 rounded-tl-none'
                    }`}>
                      {m.text}
                    </div>
                    <span className="text-[9px] text-slate-400 mt-1 px-1 font-medium">
                      {formatTime(m.timestamp)}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 border-t border-slate-100 bg-white">
              <form onSubmit={handleSend} className="flex gap-2">
                <input 
                  type="text"
                  placeholder={activeConvo?.status === 'accepted' ? "Type a message..." : "Waiting for hatch..."}
                  disabled={activeConvo?.status !== 'accepted'}
                  className="flex-1 bg-slate-50 rounded-2xl px-5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 transition-all disabled:opacity-50 border border-slate-100 shadow-inner"
                  value={inputText}
                  onChange={e => setInputText(e.target.value)}
                />
                <button 
                  type="submit"
                  disabled={activeConvo?.status !== 'accepted' || !inputText.trim()}
                  className="bg-amber-400 text-white p-3.5 rounded-2xl hover:bg-amber-500 transition-all active:scale-90 disabled:opacity-50 shadow-lg shadow-amber-100"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                </button>
              </form>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-12 text-center bg-amber-50/5">
            <div className="w-24 h-32 bg-white rounded-[50%_50%_50%_50%_/_60%_60%_40%_40%] flex items-center justify-center text-amber-500 mb-8 shadow-2xl shadow-amber-100/50 border-4 border-amber-400 rotate-3 overflow-hidden">
               <div className="w-12 h-12 bg-amber-400 rounded-full"></div>
            </div>
            <h2 className="text-2xl font-black text-slate-800 mb-3 tracking-tight">Time to Hatch a Plan!</h2>
            <p className="text-slate-400 max-w-xs text-sm leading-relaxed">Search for a friend's username in the sidebar to start a new Egg Chat.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default App;
