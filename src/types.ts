export type UserAgentMode = "desktop" | "mobile" | "custom";
export type OpenMode = "app" | "external";

export interface BookmarkInput {
  id?: number;
  url: string;
  title: string;
}

export interface Bookmark extends BookmarkInput {
  id: number;
  createdAt: number;
}

export interface PageInfo {
  url: string;
  title: string;
}

export interface SiteRuleInput {
  domain: string;
  ua?: string;
  uaMode?: UserAgentMode | "inherit";
  css?: string;
  enabled?: boolean;
  includeSubdomains?: boolean;
}

export type SiteRule = Required<SiteRuleInput>;

export interface Message {
  direction: "incoming" | "outgoing";
  text: string;
  minutesAgo: number;
  senderId?: string;
}

export interface ChatUser {
  id: string;
  name: string;
  avatar?: string;
  avatarLocale?: "zh" | "en" | "ja";
}

export type ChatMember = ChatUser;

export interface Session {
  id: string;
  name: string;
  avatar?: string;
  avatarLocale?: "zh" | "en" | "ja";
  icon?: string;
  isBot?: boolean;
  isGroup?: boolean;
  userId?: string;
  members?: ChatMember[];
  preview: string;
  minutesAgo: number;
  pinned: boolean;
  active: boolean;
  messages?: Message[];
}

export type Contact = Session;

export type MessageInput = Omit<Message, "minutesAgo"> & {
  minutesAgo?: number;
};
export type ContactInput = Pick<Contact, "name"> &
  Partial<Omit<Contact, "name" | "messages">> & {
    messages?: MessageInput[];
  };
export interface ThemeData {
  contacts: ContactInput[];
  messages: MessageInput[];
  self?: { name: string; avatar: string };
  current?: { name: string; avatar: string };
}

export interface Conversation {
  users: ChatUser[];
  sessions: Session[];
}

export interface PluginSetting {
  key: string;
  type: "text" | "json" | "select" | "switch";
  label: string;
  description?: string;
  default?: unknown;
  options?: { value: string; label: string }[];
}

export interface PluginSettingsOwner {
  id: string;
  settings?: PluginSetting[];
}

export type Awaitable<T = void> = T | Promise<T>;
export type Cleanup = () => void;
export type SetOverlay = (reason: string, open: boolean) => Promise<void>;
export type ReportError = (error: unknown, kind?: string) => void;
export type BookmarksService = ReturnType<
  typeof import("./bookmarks.ts").createBookmarksService
>;
export type SiteSettingsService = ReturnType<
  typeof import("./site-settings.ts").createSiteSettingsService
>;
export type BrowserAction =
  | "back"
  | "forward"
  | "reload"
  | "force-reload"
  | "focus-address"
  | "focus-page"
  | "focus-shell"
  | "find"
  | "find-next"
  | "find-previous"
  | "top"
  | "bottom"
  | "bookmark-add"
  | "bookmarks"
  | "bookmarks-manage"
  | "history"
  | "zoom-in"
  | "zoom-out"
  | "zoom-reset"
  | "close"
  | "reopen";
export interface ActionOptions {
  query?: string;
  backwards?: boolean;
  requestId?: number;
}
export interface FindResult {
  query: string;
  requestId: number;
  found: boolean;
}
export interface HistoryEntry extends PageInfo {
  visitedAt: number;
}
export interface PluginManifest {
  apiVersion: 1;
  id: string;
  name: string;
  version: string;
  entry: string;
  styles?: string[];
  features?: ("avatar" | "messages")[];
  settings?: PluginSetting[];
}
export interface ThemeContext {
  themeId: string;
  sdk: ReturnType<typeof import("./plugins/sdk.ts").createThemeContext>["sdk"];
  avatar: string;
  messages: Message[];
  contacts: Contact[];
  users: ChatUser[];
  sessions: Session[];
  settings: Record<string, unknown>;
  themes?: Theme[];
}
export interface ThemeMountContext {
  root: HTMLElement;
  context: ThemeContext;
  signal: AbortSignal;
  scheduleBounds: () => void;
  onSettingsChange: () => void;
}
export interface ThemeImplementation {
  renderShell: (context: ThemeContext) => string;
  renderStart: (context: ThemeContext) => string;
  mountShell?: (options: ThemeMountContext) => Cleanup | void;
  mountStart?: (
    options: Pick<ThemeMountContext, "root" | "context">,
  ) => Cleanup | void;
  onMessagesChanged?: (
    options: Pick<ThemeMountContext, "root" | "context">,
  ) => void;
  defaultMessages?: MessageInput[];
  defaultContacts?: ContactInput[];
  asset?: (path: string) => string;
  data?: unknown;
}
export type ThemeDefinition = PluginManifest & ThemeImplementation;
export type Theme = ThemeDefinition & {
  builtin: boolean;
  styles: string[];
  features: ("avatar" | "messages")[];
  settings: PluginSetting[];
  revision?: string;
  repository?: string;
};
export interface InstalledPlugin {
  manifest: PluginManifest;
  repository: string;
  revision: string;
}
