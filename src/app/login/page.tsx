const MESSAGES: Record<string, string> = {
  not_configured: 'Sign-in is not set up yet. The login settings are missing on the server.',
  denied: 'Sign-in was cancelled.',
  bad_state: 'That sign-in attempt expired. Please try again.',
  auth_failed: 'Google could not confirm your sign-in. Please try again.',
  not_allowed: 'This Google account does not have access.',
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  const message = error ? (MESSAGES[error] ?? 'Sign-in failed. Please try again.') : null

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: '#FAF9F6' }}>
      <div style={{ width: '100%', maxWidth: 360, textAlign: 'center' }}>
        <p style={{ fontFamily: 'var(--font-body), sans-serif', fontSize: 11, fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgba(116,116,116,0.7)', margin: '0 0 8px' }}>
          Weeknight Dinner Party
        </p>
        <h1 style={{ fontFamily: 'var(--font-display), serif', fontSize: 32, fontWeight: 700, color: '#2C2C2C', margin: '0 0 24px' }}>
          Command Center
        </h1>
        {message && (
          <p role="alert" style={{ fontFamily: 'var(--font-body), sans-serif', fontSize: 13, color: '#C27A54', margin: '0 0 16px' }}>{message}</p>
        )}
        <a
          href="/api/login/google"
          style={{ display: 'block', fontFamily: 'var(--font-body), sans-serif', fontSize: 14, fontWeight: 600, color: '#FAF9F6', background: '#2C2C2C', borderRadius: 10, padding: '12px 16px', textDecoration: 'none' }}
        >
          Sign in with Google
        </a>
        <p style={{ fontFamily: 'var(--font-body), sans-serif', fontSize: 12, color: 'rgba(116,116,116,0.8)', margin: '16px 0 0' }}>
          Private. One account only.
        </p>
      </div>
    </div>
  )
}
