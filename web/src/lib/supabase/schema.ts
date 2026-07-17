import type { SupabaseClient } from "@supabase/supabase-js";

// hearsay lives in its own Postgres schema so it can share a Supabase project with other
// apps (see supabase/migrations/0001_init.sql). All table/RPC calls target this schema; the
// hosted project must expose it (Dashboard -> Project Settings -> API -> Exposed schemas).
export const DB_SCHEMA = "hearsay";

// Schema-agnostic client type for helpers that just take "a Supabase client" (the concrete
// clients are typed with the non-default `hearsay` schema).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DbClient = SupabaseClient<any, any, any>;
