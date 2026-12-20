import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-6 py-12">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-go" aria-hidden>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--paper)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 2v7c0 1.1.9 2 2 2h0a2 2 0 0 0 2-2V2M5 2v20M21 15V2a5 5 0 0 0-3 4.5V12a3 3 0 0 0 3 3zM18 22v-7" />
        </svg>
      </span>
      <h1 className="page-title mt-5">Leber Family Meals</h1>
      <p className="mt-1.5 text-ink2">Enter the family password. You&apos;ll stay signed in on this device.</p>
      <LoginForm next={next ?? "/"} />
    </main>
  );
}
