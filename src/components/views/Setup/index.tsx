import type { I18nClient } from '@payloadcms/translations'
import type { AdminViewProps, ServerComponentProps } from 'payload'

import { MinimalTemplate } from '@payloadcms/next/templates'
import { formatAdminURL } from '@payloadcms/ui/shared'
import { redirect } from 'next/navigation.js'
import { Secret, TOTP } from 'otpauth'

import type { CustomTranslationsKeys, CustomTranslationsObject } from '../../../i18n/types.js'
import type { NormalizedPayloadTOTPConfig, UserWithTotp } from '../../../types.js'

import { getTotpOptionsForCollection } from '../../../utilities/getTotpOptionsForCollection.js'
import QRCode from '../../QRCode/index.js'
import Form from './Form.js'
import styles from './index.module.css'
import ShowSecret from './ShowSecret/index.js'

type Args = {
	pluginOptions: NormalizedPayloadTOTPConfig
} & AdminViewProps &
	ServerComponentProps

export const TOTPSetup: React.FC<Args> = (args) => {
	const i18n = args.i18n as I18nClient<CustomTranslationsObject, CustomTranslationsKeys>
	const {
		initPageResult: {
			req: {
				payload: {
					config: {
						routes: { admin: adminRoute, api: apiRoute },
						serverURL,
					},
				},
				user: _user,
			},
		},
		pluginOptions,
		searchParams: { back } = {},
	} = args

	const user = _user as unknown as UserWithTotp

	if (!user) {
		const url = formatAdminURL({
			adminRoute,
			path: '/login',
			serverURL,
		})

		redirect(url)
	}

	if (user.hasTotp) {
		const url = formatAdminURL({
			adminRoute,
			path: '/',
			serverURL,
		})

		redirect(url)
	}

	if (!pluginOptions.collections.includes(user.collection)) {
		const url = formatAdminURL({
			adminRoute,
			path: '/',
			serverURL,
		})

		redirect(url)
	}

	const secret = new Secret({
		size: 32,
	})
	const totpOptions = getTotpOptionsForCollection({
		collection: user.collection,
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
		secret,
	})

	return (
		<MinimalTemplate className={styles.root}>
			<h1>{i18n.t('totpPlugin:setup:title')}</h1>
			<p
				dangerouslySetInnerHTML={{
					__html: i18n.t('totpPlugin:setup:description'),
				}}
			></p>
			<div className={styles.qr}>
				<QRCode
					forceWhiteBackgroundOnQrCode={pluginOptions.forceWhiteBackgroundOnQrCode}
					totp={totp}
				/>
				<ShowSecret i18n={i18n} secret={secret.base32} />
			</div>
			<div className={styles.code}>
				<p>
					{i18n
						.t('totpPlugin:setup:enterCode')
						.replace('{digits}', totpOptions.digits.toString())}
				</p>
				<Form
					apiRoute={apiRoute}
					back={(typeof back === 'string' && back) || undefined}
					collection={user.collection}
					length={totpOptions.digits}
					secret={secret.base32}
					serverURL={serverURL}
				/>
			</div>
		</MinimalTemplate>
	)
}
