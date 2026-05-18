import type { CheckboxField, Config, TextField, UIField } from 'payload'

import type { PayloadTOTPConfig } from './types.js'

import { removeEndpointHandler } from './api/remove.js'
import { setSecret } from './api/setSecret.js'
import { verifyToken } from './api/verifyToken.js'
import { deleteCookieAfterLogout } from './hooks/deleteCookieAfterLogout.js'
import { refreshTotpCookieAfterRefresh } from './hooks/refreshTotpCookieAfterRefresh.js'
import { setHasTotp } from './hooks/setHasTotp.js'
import { i18n } from './i18n/index.js'
import { strategy } from './strategy.js'
import { totpAccess } from './totpAccess.js'
import { normalizePluginOptions } from './utilities/normalizePluginOptions.js'

const payloadTotp =
	(pluginOptions: PayloadTOTPConfig) =>
	(config: Config): Config => {
		const normalizedPluginOptions = normalizePluginOptions(pluginOptions)
		const totpStrategy = strategy(normalizedPluginOptions)
		const configuredCollections = config.collections || []
		const missingCollections = normalizedPluginOptions.collections.filter(
			(collectionSlug) =>
				!configuredCollections.some((collection) => collection.slug === collectionSlug),
		)
		const collectionsWithoutAuth = configuredCollections.filter(
			(collection) =>
				normalizedPluginOptions.collections.includes(collection.slug) && !collection.auth,
		)

		if (missingCollections.length > 0) {
			throw new Error(
				`payload-totp configured unknown collections: ${missingCollections.join(', ')}.`,
			)
		}

		if (collectionsWithoutAuth.length > 0) {
			throw new Error(
				`payload-totp requires auth-enabled collections: ${collectionsWithoutAuth
					.map((collection) => collection.slug)
					.join(', ')}.`,
			)
		}

		return {
			...config,
			admin: {
				...(config.admin || {}),
				components: {
					...(config.admin?.components || {}),
					providers: [
						...(config.admin?.components?.providers || []),
						{
							path: 'payload-totp/rsc#TOTPProvider',
							serverProps: {
								pluginOptions: normalizedPluginOptions,
							},
						},
					],
					views: {
						// Backslash versions are standard and works in general.
						// But it doesn't work well when you're using PayloadCMS
						// without `/admin`, but `/`.
						SetupTOTP: {
							Component: {
								path: 'payload-totp/rsc#TOTPSetup',
								serverProps: {
									pluginOptions: normalizedPluginOptions,
								},
							},
							exact: true,
							path: '/setup-totp',
							sensitive: false,
							strict: true,
						},
						SetupTOTPBackslash: {
							Component: {
								path: 'payload-totp/rsc#TOTPSetup',
								serverProps: {
									pluginOptions: normalizedPluginOptions,
								},
							},
							exact: true,
							path: '/setup-totp',
							sensitive: false,
							strict: true,
						},
						VerifyTOTP: {
							Component: {
								path: 'payload-totp/rsc#TOTPVerify',
								serverProps: {
									pluginOptions: normalizedPluginOptions,
								},
							},
							exact: true,
							path: '/verify-totp',
							sensitive: false,
							strict: true,
						},
						VerifyTOTPBackslash: {
							Component: {
								path: 'payload-totp/rsc#TOTPVerify',
								serverProps: {
									pluginOptions: normalizedPluginOptions,
								},
							},
							exact: true,
							path: '/verify-totp',
							sensitive: false,
							strict: true,
						},
						// Fix for https://github.com/GeorgeHulpoi/payload-totp/issues/46
						// The order is important!
						...(config.admin?.components?.views || {}),
					},
				},
			},
			collections: [
				...configuredCollections.map((collection) => {
					if (normalizedPluginOptions.collections.includes(collection.slug)) {
						return {
							...collection,
							access: {
								...(collection.access || {}),
								create:
									normalizedPluginOptions.disableAccessWrapper ||
									collection.custom?.totp?.disableAccessWrapper?.create
										? collection.access?.create
										: totpAccess(collection.access?.create),
								delete:
									normalizedPluginOptions.disableAccessWrapper ||
									collection.custom?.totp?.disableAccessWrapper?.delete
										? collection.access?.delete
										: totpAccess(collection.access?.delete),
								read:
									normalizedPluginOptions.disableAccessWrapper ||
									collection.custom?.totp?.disableAccessWrapper?.read
										? collection.access?.read
										: totpAccess(collection.access?.read),
								readVersions:
									normalizedPluginOptions.disableAccessWrapper ||
									collection.custom?.totp?.disableAccessWrapper?.readVersions
										? collection.access?.readVersions
										: totpAccess(collection.access?.readVersions),
								unlock:
									normalizedPluginOptions.disableAccessWrapper ||
									collection.custom?.totp?.disableAccessWrapper?.unlock
										? collection.access?.unlock
										: totpAccess(collection.access?.unlock),
								update:
									normalizedPluginOptions.disableAccessWrapper ||
									collection.custom?.totp?.disableAccessWrapper?.update
										? collection.access?.update
										: totpAccess(collection.access?.update),
							},
							auth: {
								...(typeof collection.auth === 'object' ? collection.auth : {}),
								strategies: [
									totpStrategy,
									...(typeof collection.auth === 'object'
										? (collection.auth?.strategies || []).filter(
												(authStrategy) => authStrategy.name !== totpStrategy.name,
											)
										: []),
								],
							},
							fields: [
								...(collection.fields || []),
								{
									name: 'totpSecret',
									type: 'text',
									access: {
										create: () => false,
										read: () => false,
										update: () => false,
									},
									admin: {
										disableBulkEdit: true,
										disableListColumn: true,
										disableListFilter: true,
										hidden: true,
									},
									disableBulkEdit: true,
									disableListColumn: true,
									disableListFilter: true,
								} as TextField,
								{
									name: 'totpSecretUI',
									type: 'ui',
									admin: {
										components: {
											Field: {
												path: 'payload-totp/rsc#TOTPField',
												serverProps: {
													pluginOptions: normalizedPluginOptions,
												},
											},
										},
										disableListColumn: true,
									},
								} as UIField,
								{
									name: 'hasTotp',
									type: 'checkbox',
									access: {
										read: ({ data, req: { user } }) =>
											data && user && data?.id === user?.id,
									},
									admin: {
										disableBulkEdit: true,
										disableListColumn: true,
										disableListFilter: true,
										hidden: true,
									},
									hooks: {
										afterRead: [setHasTotp(normalizedPluginOptions)],
									},
									virtual: true,
								} as CheckboxField,
							],
							hooks: {
								...(collection.hooks || {}),
								afterLogout: [
									...(collection.hooks?.afterLogout || []),
									deleteCookieAfterLogout,
								],
								afterRefresh: [
									...(collection.hooks?.afterRefresh || []),
									refreshTotpCookieAfterRefresh(normalizedPluginOptions),
								],
							},
						}
					} else {
						return {
							...collection,
							access: {
								...(collection.access || {}),
								create:
									normalizedPluginOptions.disableAccessWrapper ||
									collection.custom?.totp?.disableAccessWrapper?.create
										? collection.access?.create
										: totpAccess(collection.access?.create),
								delete:
									normalizedPluginOptions.disableAccessWrapper ||
									collection.custom?.totp?.disableAccessWrapper?.delete
										? collection.access?.delete
										: totpAccess(collection.access?.delete),
								read:
									normalizedPluginOptions.disableAccessWrapper ||
									collection.custom?.totp?.disableAccessWrapper?.read
										? collection.access?.read
										: totpAccess(collection.access?.read),
								readVersions:
									normalizedPluginOptions.disableAccessWrapper ||
									collection.custom?.totp?.disableAccessWrapper?.readVersions
										? collection.access?.readVersions
										: totpAccess(collection.access?.readVersions),
								unlock:
									normalizedPluginOptions.disableAccessWrapper ||
									collection.custom?.totp?.disableAccessWrapper?.unlock
										? collection.access?.unlock
										: totpAccess(collection.access?.unlock),
								update:
									normalizedPluginOptions.disableAccessWrapper ||
									collection.custom?.totp?.disableAccessWrapper?.update
										? collection.access?.update
										: totpAccess(collection.access?.update),
							},
						}
					}
				}),
			],
			custom: {
				...(config.custom || {}),
				totp: {
					pluginOptions: normalizedPluginOptions,
				},
			},
			endpoints: [
				...(config.endpoints || []),
				{
					handler: setSecret(normalizedPluginOptions),
					method: 'post',
					path: '/setup-totp',
				},
				{
					handler: verifyToken(normalizedPluginOptions),
					method: 'post',
					path: '/verify-totp',
				},
				{
					handler: removeEndpointHandler(normalizedPluginOptions),
					method: 'post',
					path: '/remove-totp',
				},
			],
			globals: [
				...(config.globals || []).map((global) => {
					return {
						...global,
						access: {
							...(global.access || {}),
							read:
								normalizedPluginOptions.disableAccessWrapper ||
								global.custom?.totp?.disableAccessWrapper?.read
									? global.access?.read
									: totpAccess(global.access?.read),
							readDrafts:
								normalizedPluginOptions.disableAccessWrapper ||
								global.custom?.totp?.disableAccessWrapper?.readDrafts
									? global.access?.readDrafts
									: totpAccess(global.access?.readDrafts),
							readVersions:
								normalizedPluginOptions.disableAccessWrapper ||
								global.custom?.totp?.disableAccessWrapper?.readVersions
									? global.access?.readVersions
									: totpAccess(global.access?.readVersions),
							update:
								normalizedPluginOptions.disableAccessWrapper ||
								global.custom?.totp?.disableAccessWrapper?.update
									? global.access?.update
									: totpAccess(global.access?.update),
						},
					}
				}),
			],
			i18n: i18n(config.i18n),
		}
	}

export { payloadTotp, totpAccess }
export type {
	PayloadTOTPCollectionConfig,
	PayloadTOTPConfig,
	NormalizedPayloadTOTPConfig,
	TotpTokenPayload,
	UserWithTotp,
} from './types.js'
