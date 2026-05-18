import jwt from 'jsonwebtoken'
import { cookies } from 'next/headers.js'
import { type CollectionSlug, getCookieExpiration, type IncomingAuthType } from 'payload'

import type { TotpTokenPayload, UserWithTotp } from './types.js'

type Args = {
	authConfig: Omit<IncomingAuthType, 'cookies'> & Required<Pick<IncomingAuthType, 'cookies'>>
	collection: CollectionSlug
	cookiePrefix: string
	originalStrategy?: string
	secret: string
	user: UserWithTotp
}

export async function setCookie({
	authConfig,
	collection,
	cookiePrefix,
	originalStrategy,
	secret,
	user,
}: Args) {
	const originalStrategyName = originalStrategy ?? user._strategy

	if (!originalStrategyName) {
		return
	}

	const token = jwt.sign(
		{
			collection,
			originalStrategy: originalStrategyName,
			userId: user.id,
		} satisfies TotpTokenPayload,
		secret,
		{
			expiresIn: authConfig.tokenExpiration || 7200,
		},
	)

	const sameSite =
		typeof authConfig.cookies.sameSite === 'string'
			? (authConfig.cookies.sameSite.toLocaleLowerCase() as 'lax' | 'none' | 'strict')
			: authConfig.cookies.sameSite
				? 'strict'
				: undefined

	const cookieStore = await cookies()

	cookieStore.set(`${cookiePrefix}-totp`, token, {
		domain: authConfig.cookies.domain ?? undefined,
		expires: getCookieExpiration({
			seconds: authConfig.tokenExpiration || 7200,
		}),
		httpOnly: true,
		path: '/',
		sameSite,
		secure: authConfig.cookies.secure,
	})
}
