import type { NormalizedPayloadTOTPConfig, PayloadTOTPConfig } from '../types.js'

export function normalizePluginOptions(
	pluginOptions: PayloadTOTPConfig,
): NormalizedPayloadTOTPConfig {
	const configuredCollections = [
		...(pluginOptions.collection ? [pluginOptions.collection] : []),
		...(pluginOptions.collections || []),
	]
	const collections = [...new Set(configuredCollections)]

	if (collections.length === 0) {
		throw new Error('payload-totp requires `collection` or `collections`.')
	}

	return {
		...pluginOptions,
		collections,
		legacyCollection: pluginOptions.collection,
	}
}
