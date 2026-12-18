export interface UserInfo {
  id: number;
  firstName: string;
  lastName: string | null;
  username: string | null;
  photoUrl: string | null;
  displayName: string;
}

export interface DevUserOption {
  id: number;
  displayName: string;
  username: string | null;
}

export interface MeResponse {
  user: UserInfo;
  devMode: boolean;
  devUsers: DevUserOption[];
  botUsername: string;
  botStarted: boolean;
  miniAppShortName: string;
}

export interface RoomSummary {
  id: string;
  code: string;
  title: string;
  description: string;
  budget: string;
  exchangeDate: string;
  ownerId: number;
  isOwner: boolean;
  status: 'lobby' | 'drawn';
  participantCount: number;
  revealed: boolean;
  createdAt: string;
  drawnAt: string | null;
}

export interface WishlistLink {
  title: string;
  url: string;
}

export interface WishlistData {
  want: string;
  avoid: string;
  links: WishlistLink[];
}

export interface RoomParticipant {
  user: UserInfo;
  isOwner: boolean;
  hasWishlist: boolean;
  joinedAt: string;
  revealed?: boolean;
  wishlist?: WishlistData;
}

export interface ExclusionItem {
  id: number;
  giverId: number;
  receiverId: number;
}

export interface DatePollOption {
  id: number;
  label: string;
  voteCount: number;
  percent: number;
  votedByMe: boolean;
  voters: UserInfo[];
}

export interface DatePollData {
  options: DatePollOption[];
  totalParticipants: number;
  totalVoters: number;
}

export interface RoomDetailResponse {
  room: {
    id: string;
    code: string;
    title: string;
    description: string;
    budget: string;
    exchangeDate: string;
    ownerId: number;
    isOwner: boolean;
    status: 'lobby' | 'drawn';
    createdAt: string;
    drawnAt: string | null;
    inviteUrl: string;
  };
  myWishlist: WishlistData;
  canEditWishlist: boolean;
  revealed: boolean;
  participants: RoomParticipant[];
  exclusions: ExclusionItem[];
  recipient: {
    user: UserInfo;
    wishlist: WishlistData;
  } | null;
  chatStats: {
    asSantaCount: number;
    withSantaCount: number;
  };
  roomChatCount: number;
  datePoll: DatePollData;
}

export interface ChatMessage {
  id: number;
  senderRole: 'santa' | 'recipient';
  isMine: boolean;
  body: string;
  createdAt: string;
}

export interface RoomChatMessage {
  id: number;
  body: string;
  createdAt: string;
  isMine: boolean;
  user: UserInfo;
}
