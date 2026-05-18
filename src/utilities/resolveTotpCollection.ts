import type { CollectionSlug } from 'payload'

import type { NormalizedPayloadTOTPConfig, UserWithTotp } from '../types.js'

type UserWithCollection = Pick<UserWithTotp, 'collection'>

export type ResolvedTotpCollection = {
	collection: CollectionSlug
}

export function resolveTotpCollection({
	pluginOptions,
	user,
}: {
	pluginOptions: NormalizedPayloadTOTPConfig
	user?: null | UserWithCollection
}): null | ResolvedTotpCollection {
	if (!user?.collection) {
		return null
	}

	if (!pluginOptions.collections.includes(user.collection)) {
		return null
	}

	return {
		collection: user.collection,
	}
}

export function resolveTokenCollection({
	pluginOptions,
	tokenCollection,
}: {
	pluginOptions: NormalizedPayloadTOTPConfig
	tokenCollection?: CollectionSlug
}): CollectionSlug | undefined {
	if (tokenCollection) {
		return pluginOptions.collections.includes(tokenCollection) ? tokenCollection : undefined
	}

	return pluginOptions.collections.length === 1 ? pluginOptions.collections[0] : undefined
}
