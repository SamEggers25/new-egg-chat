
export interface User {
  id: string;
  username: string;
  avatar: string;
  status: 'online' | 'offline' | 'idle';
  password?: string; // Stored for verification
}

export interface Conversation {
  id: string;
  participants: string[];
  status: 'pending' | 'accepted';
  initiatorId: string;
  lastMessage?: string;
  updatedAt: number;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  text: string;
  timestamp: number;
}
