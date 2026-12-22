import { redirect } from 'next/navigation'

/** Where imported games used to be. */
export default function UploadsPage() {
  redirect('/settings?tab=import')
}
