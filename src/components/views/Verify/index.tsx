import type { I18nClient } from '@payloadcms/translations'
import type { AdminViewProps, ServerComponentProps } from 'payload'

import { MinimalTemplate } from '@payloadcms/next/templates'
import { formatAdminURL } from '@payloadcms/ui/shared'
import { redirect } from 'next/navigation.js'

import type { CustomTranslationsKeys, CustomTranslationsObject } from '../../../i18n/types.js'
import type { NormalizedPayloadTOTPConfig, UserWithTotp } from '../../../types.js'

import { getTotpOptionsForCollection } from '../../../utilities/getTotpOptionsForCollection.js'
import Form from './Form.js'
import styles from './index.module.css'

type Args = {
	pluginOptions: NormalizedPayloadTOTPConfig
} & AdminViewProps &
	ServerComponentProps

export const TOTPVerify: React.FC<Args> = (args) => {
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

	if (
		!user.hasTotp ||
		user._strategy === 'totp' ||
		!pluginOptions.collections.includes(user.collection)
	) {
		const url = formatAdminURL({
			adminRoute,
			path: '/',
			serverURL,
		})

		redirect(url)
	}

	const totpOptions = getTotpOptionsForCollection({
		collection: user.collection,
		pluginOptions,
	})

	return (
		<MinimalTemplate className={styles.root}>
			<h1>{i18n.t('totpPlugin:verify:title')}</h1>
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
				serverURL={serverURL}
			/>
		</MinimalTemplate>
	)
}
