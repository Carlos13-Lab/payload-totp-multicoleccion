import type { AuthStrategy } from 'payload'

import jwt from 'jsonwebtoken'
import { cookies } from 'next/headers.js'

import type { NormalizedPayloadTOTPConfig, TotpTokenPayload } from './types.js'

import { resolveTokenCollection } from './utilities/resolveTotpCollection.js'

export function strategy(pluginOptions: NormalizedPayloadTOTPConfig): AuthStrategy {
	return {
		name: 'totp',
		authenticate: async (args) => {
			const { payload } = args
			const cookieStore = await cookies()
			const token = cookieStore.get(`${payload.config.cookiePrefix}-totp`)

			if (!token) {
				return {
					user: null,
				}
			}

			let tokenPayload: TotpTokenPayload

			try {
				tokenPayload = jwt.verify(token.value, payload.secret) as TotpTokenPayload
				// eslint-disable-next-line @typescript-eslint/no-unused-vars
			} catch (err) {
				// TODO: Log it
				return {
					user: null,
				}
			}

			const tokenCollection = resolveTokenCollection({
				pluginOptions,
				tokenCollection: tokenPayload.collection,
			})

			if (!tokenCollection) {
				return {
					user: null,
				}
			}

			const originalStrategy = payload.authStrategies.find(
				(strategy) => strategy.name === tokenPayload.originalStrategy,
			)

			if (!originalStrategy) {
				return {
					user: null,
				}
			}

			const originalStrategyResult = await originalStrategy.authenticate(args)
			const user = originalStrategyResult.user

			if (user?.id === tokenPayload.userId && user.collection === tokenCollection) {
				return {
					user: {
						...user,
						_strategy: 'totp',
					},
				}
			} else {
				return {
					user: null,
				}
			}
		},
	}
}
