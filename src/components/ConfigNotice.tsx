/** Shown instead of the app when the Firebase env vars are missing. */
export default function ConfigNotice() {
  return (
    <div className="flex items-center justify-center h-dvh bg-page px-4">
      <div className="max-w-md bg-surface border border-line rounded-card p-6 text-base text-ink-2 flex flex-col gap-2">
        <h1 className="text-ink font-semibold text-md">Firebase isn&apos;t configured</h1>
        <p>
          Copy <code>.env.local.example</code> to <code>.env.local</code>, fill in the Firebase web
          config, and restart the dev server.
        </p>
        <p className="text-ink-3 text-sm">
          The console also needs Google sign-in enabled and a Firestore database created. See the
          README.
        </p>
      </div>
    </div>
  )
}
