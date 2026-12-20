import Link from "next/link";
import { createRecipe } from "./actions";
import { RecipeForm, EMPTY_RECIPE } from "@/components/RecipeForm";

export default function NewRecipePage() {
  return (
    <>
      <main className="mx-auto w-full max-w-2xl px-4 py-5 sm:py-8">
        <Link href="/recipes" className="link text-sm">
          Back to Recipes
        </Link>
        <h1 className="page-title mt-2">Add a recipe</h1>
        <RecipeForm action={createRecipe} initial={EMPTY_RECIPE} showImport submitLabel="Save recipe" />
      </main>
    </>
  );
}
