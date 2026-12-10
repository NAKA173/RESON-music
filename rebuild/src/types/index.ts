export type Plan = 'free' | 'standard' | 'student' | 'support_plus';
export type Visibility = 'public' | 'followers' | 'private' | 'supporter_only';
export type User = {
  id: string; displayName: string; handle: string; role: 'listener' | 'artist' | 'admin';
  plan: Plan; bio: string; musicTags: string[]; avatar: string; verified: boolean;
};
export type Artist = {
  id: string; userId: string; name: string; slug: string; bio: string; location: string;
  tags: string[]; cover: string; avatar: string; verified: boolean; founding: boolean;
  followers: number; followed: boolean; plays: number; monthlyListeners: number;
};
export type Track = {
  id: string; artistId: string; title: string; artist: string; album: string; duration: number;
  genre: string; tags: string[]; cover: string; color: string; isAi: boolean; plays: number;
  supports: number; boosts: number; completionRate: number; releaseDate: string;
  liked: boolean; status: 'active' | 'pending' | 'hidden';
};
export type Post = {
  id: string; userId: string; author: string; handle: string; avatar: string; artistId?: string;
  content: string; trackId?: string; visibility: Visibility; createdAt: string;
  likes: number; liked: boolean; comments: Comment[];
};
export type Comment = { id: string; userId: string; author: string; content: string; createdAt: string };
export type Playlist = { id: string; userId: string; name: string; description: string; visibility: Visibility | 'unlisted'; trackIds: string[]; createdAt: string };
export type Support = { id: string; artistId: string; artist: string; trackId?: string; kind: 'tip' | 'boost'; amount: number; artistAmount: number; createdAt: string; simulated: boolean };
export type Notification = { id: string; content: string; read: boolean; createdAt: string };
export type Bootstrap = {
  user: User | null; artists: Artist[]; tracks: Track[]; posts: Post[]; playlists: Playlist[];
  supports: Support[]; notifications: Notification[];
  likes: string[]; following: string[]; boostRemaining: number; listeningSeconds: number;
  settings: { hideAi: boolean }; mode: 'local'; paymentsEnabled: boolean; emailEnabled: boolean;
  inviteCode: string | null; inviteCount: number;
  scheduledPlan: Plan | null; scheduledAt: string | null;
};
export type ActionInput = { type: string; [key: string]: unknown };
