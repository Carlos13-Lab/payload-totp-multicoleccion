import type { FieldHook, User } from 'payload'

import type { NormalizedPayloadTOTPConfig } from '../types.js'

import { getTotpSecret } from '../utilities/getTotpSecret.js'

export const setHasTotp: (pluginOptions: NormalizedPayloadTOTPConfig) => FieldHook =
	(pluginOptions) =>
	async ({ collection, data, req: { payload } }) => {
		const totpSecret = await getTotpSecret({
			collection: collection?.slug || pluginOptions.collections[0],
			payload,
			user: data as User,
		})

		return Boolean(totpSecret)
	}
