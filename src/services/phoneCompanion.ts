import { callable } from "@decky/api";
import type { Language } from "../i18n";

export type PhoneSession = {
  url: string;
  ip: string;
  port: number;
  pair_code: string;
  query: string;
};

export type PhoneStatus = {
  connected: boolean;
  device: string;
  last_seen_seconds?: number | null;
  received_total: number;
};

export type PhoneInboxItem = {
  id: number;
  kind: "url" | "data_url";
  name?: string;
  url?: string;
  data_url?: string;
};

export const startPhoneCompanion = callable<[query: string, language: Language], PhoneSession>("start_phone_companion");
export const stopPhoneCompanion = callable<[], boolean>("stop_phone_companion");
export const getPhoneInbox = callable<[afterId: number], PhoneInboxItem[]>("get_phone_inbox");
export const getPhoneStatus = callable<[], PhoneStatus>("get_phone_status");
