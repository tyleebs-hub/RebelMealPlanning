import Link from "next/link";
import { notFound } from "next/navigation";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/server";
import type { Ingredient, Recipe, Step } from "@/lib/types";
import { MealTypeChips, TimeLine } from "@/components/recipe-meta";
import { RecipeFlagToggles } from "@/components/RecipeFlagToggles";
import { recipeJsonLd } from "@/lib/jsonld";
import { publicImageUrl } from "@/lib/storage";
import { PhotoUpload } from "@/components/PhotoUpload";
import { DishArt } from "@/components/DishArt";
import { hueForRecipe } from "@/lib/hues";
import { QuickAddButton } from "@/components/week/QuickAdd";
import { DeleteRecipeButton } from "@/components/DeleteRecipeButton";
import { recipeCost, money } from "@/lib/cost";
import { loadPricesFor } from "@/lib/cost-data";
import { ScaledIngredients } from "@/components/ScaledIngredients";
import { currentSession } from "@/lib/session";
import { StarRating } from "@/components/StarRating";
import { StepList } from "@/components/StepList";
import { BatchScope } from "@/components/Batch";
import { StartCooking } from "@/components/cook/StartCooking";
import { LibraryBackLink } from "@/components/LibraryBackLink";
import { loadRatings } from "@/lib/ratings";
import { dateLabelIso, tzFor } from "@/lib/week";

export const dynamic = "force-dynamic";

export default async function RecipeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = getSupabase();

  if (!isSupabaseConfigured || !supabase) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
        <LibraryBackLink />
        <div className="mt-6 card p-5 text-sm">
          Supabase not connected yet. See{" "}
          <code className="tabular-nums">.env.local.example</code>.
        </div>
      </main>
    );
  }

  const [{ data: recipe }, { data: ingredients }, { data: steps }] =
    await Promise.all([
      supabase.from("recipes").select("*").eq("id", id).maybeSingle(),
      supabase
        .from("ingredients")
        .select("*")
        .eq("recipe_id", id)
        .order("sort_order", { ascending: true }),
      supabase
        .from("steps")
        .select("*")
        .eq("recipe_id", id)
        .order("sort_order", { ascending: true }),
    ]);

  if (!recipe) notFound();

  const r = recipe as Recipe;
  const session = await currentSession();
  const household = session?.household ?? "leber";
  // Recipes belong to one household; don't expose another's by guessed URL.
  if (r.household_id !== household) notFound();
  const ratingEntries = (await loadRatings([r.id])).get(r.id) ?? [];
  const myStars = ratingEntries.find((e) => e.who === session?.who)?.stars ?? null;
  const ings = (ingredients ?? []) as Ingredient[];
  const stps = (steps ?? []) as Step[];
  const rc = r.flat_cost != null ? { cost: r.flat_cost, unpriced: 0, total: 0 } : recipeCost(ings, await loadPricesFor(household, ings));
  const jsonLd = recipeJsonLd(r, ings, stps);
  const imageUrl = publicImageUrl(r.image_path);

  const facts = [
    `Makes ${r.base_servings}`,
    rc.cost > 0 ? `about ${money(rc.cost / r.base_servings)} a serving${rc.unpriced > 0 ? ` (${rc.unpriced} unpriced)` : ""}` : null,
    r.last_made_at ? `last made ${dateLabelIso(r.last_made_at)}` : null,
  ].filter(Boolean).join(", ");

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-5 sm:py-8">
      {/* schema.org/Recipe for Safari > Share to Paprika. See CLAUDE.md. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <LibraryBackLink />

      <div className="card mt-3 overflow-hidden">
        <DishArt imageUrl={imageUrl} title={r.title} hue={hueForRecipe(r.id)} mealTypes={r.meal_types} tall />
      </div>

      <BatchScope>
      <header className="mt-5">
        <h1 className="page-title">{r.title}</h1>
        <div className="mt-2">
          <TimeLine recipe={r} />
          <p className="text-sm text-ink2">{facts}</p>
          {r.source_name && (
            <p className="text-sm text-ink2">
              From{" "}
              {r.source_url ? (
                <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="link">{r.source_name}</a>
              ) : (
                r.source_name
              )}
            </p>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {stps.length > 0 && <StartCooking recipeId={r.id} title={r.title} />}
          <QuickAddButton recipeId={r.id} recipeTitle={r.title} tz={tzFor(household)} variant={stps.length > 0 ? "plain" : "full"} />
          <Link href={`/recipes/${r.id}/edit`} className="btn">Edit</Link>
        </div>
        <div className="mt-5 flex flex-col gap-3">
          <StarRating
            recipeId={r.id}
            mine={myStars}
            others={ratingEntries.filter((e) => e.who !== session?.who)}
            prompt="Rate it"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <MealTypeChips types={r.meal_types} />
            {r.is_component && <span className="tag">Prep batch</span>}
          </div>
          <RecipeFlagToggles
            recipeId={r.id}
            initial={{ reheats_well: r.reheats_well, kids_like: r.kids_like, scales_cheaply: r.scales_cheaply }}
          />
        </div>
      </header>

      {r.notes && <p className="mt-6 rounded-2xl bg-rule2 px-4 py-3 text-[0.9375rem] leading-relaxed">{r.notes}</p>}

      <section className="mt-8">
        <h2 className="section-title">Ingredients</h2>
        {ings.length === 0 ? (
          <p className="mt-2 text-ink2">No ingredients listed.</p>
        ) : (
          <ScaledIngredients ingredients={ings} baseServings={r.base_servings} />
        )}
      </section>

      <section className="mt-9">
        <h2 className="section-title">Steps</h2>
        {stps.length === 0 ? (
          <p className="mt-2 text-ink2">No steps listed.</p>
        ) : (
          <StepList steps={stps.map((s) => s.body ?? "")} ingredients={ings} />
        )}
      </section>
      </BatchScope>

      <div className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
        <PhotoUpload recipeId={r.id} hasPhoto={!!imageUrl} />
        <DeleteRecipeButton recipeId={r.id} title={r.title} />
      </div>
    </main>
  );
}
