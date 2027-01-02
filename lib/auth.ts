import { report } from './monitor'
import type { NextAuthOptions } from 'next-auth'
import GoogleProvider from 'next-auth/providers/google'
import { findActor } from '@/lib/server/people'

export const authOptions: NextAuthOptions = {
  logger: { error: () => report('auth'), warn: () => report('auth') },
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: { params: { prompt: 'select_account' } },
    }),
  ],
  callbacks: {
    // Only people already in the students or staffs table may sign in.
    async signIn({ user }) {
      try {
        return (await findActor(user.email)) ? true : '/auth-error?type=not_found'
      } catch {
        report('registration')
        return '/auth-error?type=database_error'
      }
    },
    // `user` is only present at sign-in. The role is used to pick a dashboard;
    // API routes look the person up again and never trust this copy.
    async jwt({ token, user }) {
      if (user) {
        const actor = await findActor(user.email)
        if (actor) {
          token.role = actor.role
          token.name = actor.name
        }
      }
      return token
    },
    async session({ session, token }) {
      session.user.name = token.name
      session.user.role = token.role
      return session
    },
  },
  pages: { signIn: '/login', error: '/auth-error' },
  session: { strategy: 'jwt' },
}
