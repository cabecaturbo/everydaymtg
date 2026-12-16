"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase is optional while building: without these two variables the app
 * keeps decks and scores in the browser. With them, it saves to your project
 * (see supabase/migrations) and players can sign in.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient | null {
  if (!url || !anonKey) return null;
  client ??= createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  return client;
}

export const supabaseConfigured = Boolean(url && anonKey);
