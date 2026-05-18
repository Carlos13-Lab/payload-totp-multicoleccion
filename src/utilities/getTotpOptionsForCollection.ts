import type { CollectionSlug } from 'payload'

import type { NormalizedPayloadTOTPConfig } from '../types.js'

type ResolvedTOTPOptions = {
	algorithm: string
	digits: number
	issuer: string
	period: number
}

export function getTotpOptionsForCollection({
	collection,
	pluginOptions,
}: {
	collection: CollectionSlug
	pluginOptions: NormalizedPayloadTOTPConfig
}): ResolvedTOTPOptions {
	const collectionOptions = pluginOptions.collectionOptions?.find(
		(item) => item.collection === collection,
	)

	return {
		algorithm: collectionOptions?.totp?.algorithm || pluginOptions.totp?.algorithm || 'SHA1',
		digits: collectionOptions?.totp?.digits || pluginOptions.totp?.digits || 6,
		issuer: collectionOptions?.totp?.issuer || pluginOptions.totp?.issuer || 'Payload',
		period: collectionOptions?.totp?.period || pluginOptions.totp?.period || 30,
	}
}
