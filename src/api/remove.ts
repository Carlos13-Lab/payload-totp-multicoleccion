import type { I18nClient } from '@payloadcms/translations'
import type { BasePayload, PayloadHandler } from 'payload'

import { Secret, TOTP } from 'otpauth'

import type { CustomTranslationsKeys, CustomTranslationsObject } from '../i18n/types.js'
import type { NormalizedPayloadTOTPConfig, UserWithTotp } from '../types.js'

import { getTotpOptionsForCollection } from '../utilities/getTotpOptionsForCollection.js'
import { getTotpSecret } from '../utilities/getTotpSecret.js'
import { removeCookie } from '../utilities/removeCookie.js'
import { isTokenTOTPBody } from '../utilities/requestBody.js'
import { resolveTotpCollection } from '../utilities/resolveTotpCollection.js'

export function removeEndpointHandler(pluginOptions: NormalizedPayloadTOTPConfig) {
	const handler: PayloadHandler = async (req) => {
		const { payload, user } = req as unknown as { payload: BasePayload; user: UserWithTotp }
		const i18n = req.i18n as unknown as I18nClient<
			CustomTranslationsObject,
			CustomTranslationsKeys
		>

		if (!user) {
			return Response.json({ message: i18n.t('error:unauthorized'), ok: false })
		}

		if (!user.hasTotp || pluginOptions.forceSetup) {
			return Response.json({ message: i18n.t('error:unauthorized'), ok: false })
		}

		const resolved = resolveTotpCollection({
			pluginOptions,
			user,
		})

		if (!resolved) {
			return Response.json({ message: i18n.t('error:unauthorized'), ok: false })
		}

		let data: unknown

		try {
			data = req.json && (await req.json())
			// eslint-disable-next-line @typescript-eslint/no-unused-vars, no-empty
		} catch (err) {}

		// TODO: A better validation
		if (!isTokenTOTPBody(data)) {
			return Response.json({ message: i18n.t('error:unspecific'), ok: false })
		}

		const totpSecret = await getTotpSecret({
			collection: resolved.collection,
			payload,
			user,
		})

		if (!totpSecret) {
			return Response.json({ message: i18n.t('error:unauthorized'), ok: false })
		}

		const totpOptions = getTotpOptionsForCollection({
			collection: resolved.collection,
			pluginOptions,
		})

		const totp = new TOTP({
			algorithm: totpOptions.algorithm,
			digits: totpOptions.digits,
			issuer: totpOptions.issuer,
			// eslint-disable-next-line @typescript-eslint/ban-ts-comment
			// @ts-ignore
			label: user.email || user.username,
			period: totpOptions.period,
			secret: Secret.fromBase32(totpSecret),
		})

		const delta = totp.validate({ token: data.token, window: 1 })

		if (delta === null) {
			return Response.json({ message: i18n.t('totpPlugin:setup:incorrectCode'), ok: false })
		}

		await payload.update({
			id: user.id,
			collection: resolved.collection,
			data: {
				totpSecret: null,
			},
			overrideAccess: true,
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
		} as any) // TODO: Report this to Payload

		await removeCookie(payload.config.cookiePrefix)

		return Response.json({ ok: true })
	}

	return handler
}

export interface IResponse {
	message?: string
	ok: boolean
}
