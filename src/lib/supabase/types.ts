import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/** A Supabase client typed for this project's schema, however it was authenticated. */
export type Db = SupabaseClient<Database>;
