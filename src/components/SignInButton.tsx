'use client'

import Button from '@/components/Button'
import { signInWithGoogle } from '@/lib/auth'

export default function SignInButton() {
  return (
    <Button size="lg" onClick={() => signInWithGoogle()}>
      Continue with Google
    </Button>
  )
}
