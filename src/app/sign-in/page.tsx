import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getUser } from '@/lib/buildbase';
import Unauthorized from '../unauthorized';

export const metadata: Metadata = { title: 'Sign in' };

/**
 * The sign-in screen with a 200: what a signed-out visitor gets for the
 * home page (a rewrite in next.config.ts, when the request carries no
 * session cookie), so agents and readiness checkers read the home page and
 * its Link header. Every other page still answers a signed-out visitor
 * with the same screen and a 401 (unauthorized.tsx). Someone signed in who
 * opens /sign-in goes to the dashboard.
 */
export default async function SignIn() {
  if (await getUser()) redirect('/');
  return <Unauthorized />;
}
