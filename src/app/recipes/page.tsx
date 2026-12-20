import Link from "next/link";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/server";
import type { Recipe } from "@/lib/types";
import { RecipeLibraryGrid } from "@/components/RecipeLibraryGrid";
import { currentHousehold } from "@/lib/session";
import { tzFor } from "@/lib/week";
import { loadCookHistory } from "@/lib/cook-history";
import { Icon } from "@/components/Icon";

export const dynamic = "force-dynamic";

// Only what a library tile shows or filters on; full rows are ~5x the download.
const TILE_COLS =
  "id,title,meal_types,image_path,active_min,total_min,scales_cheaply,reheats_well,kids_like,is_component";

function SetupNotice() {
  return (
    <div className="card p-5 text-sm">
      <p className="font-semibold">Supabase not connected yet</p>
      <p className="mt-1">
        Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
        <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in{" "}
        <code>.env.local</code>, then apply the migration
        and seed. See <code>.env.local.example</code>.
      </p>
    </div>
  );
}

export default async function RecipesPage() {
  const supabase = getSupabase();
  const household = (await currentHousehold()) ?? "leber";

  const recipes: Recipe[] = [];
  let loadError: string | null = null;

  if (supabase) {
    // Page past PostgREST's 1000-row cap so the whole library shows.
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from("recipes")
        .select(TILE_COLS)
        .eq("household_id", household)
        .or("source_name.is.null,source_name.neq.Custom") // typed nights ("in n out") aren't recipes
        .order("title", { ascending: true })
        .range(from, from + 999);
      if (error) { loadError = error.message; break; }
      const batch = (data ?? []) as unknown as Recipe[];
      recipes.push(...batch);
      if (batch.length < 1000) break;
    }
  }

  const timesCooked = Object.fromEntries((await loadCookHistory(household)).map((h) => [h.id, h.times]));

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-5 sm:py-8">
      <header className="mb-4 flex items-center justify-between gap-3">
        <h1 className="page-title">Recipes</h1>
        <Link href="/recipes/new" className="btn btn-sm">
          <Icon name="plus" size={16} /> Add recipe
        </Link>
      </header>

      {!isSupabaseConfigured && <SetupNotice />}

      {isSupabaseConfigured && loadError && (
        <div role="alert" className="card p-5">
          <p className="font-medium">The recipes didn&apos;t load</p>
          <p className="mt-1 text-sm text-ink2">Try again in a minute. Details: {loadError}</p>
        </div>
      )}

      {isSupabaseConfigured && !loadError && recipes.length === 0 && (
        <div className="card p-6 text-center">
          <p className="font-medium">No recipes yet</p>
          <p className="mt-1 text-sm text-ink2">Add your first one, or paste a link to import it.</p>
        </div>
      )}

      {isSupabaseConfigured && !loadError && recipes.length > 0 && (
        <RecipeLibraryGrid recipes={recipes} timesCooked={timesCooked} tz={tzFor(household)} />
      )}
    </main>
  );
}
